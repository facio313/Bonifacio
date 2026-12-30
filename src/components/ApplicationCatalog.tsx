import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import type { App } from '../types/app'
import './application-catalog.css'

declare const __LOCAL_PORTFOLIO__: boolean

interface Entry { id: string; title: string; href: string; description: string }
interface Catalog {
  entries: Entry[]
  accessibleApplicationIds: string[]
  revision: string
  role: 'user' | 'admin' | 'chief-admin'
  canManage: boolean
  redirect?: string | null
}
type Status = 'portfolio' | 'loading' | 'local' | 'ready' | 'error' | 'signed-out' | 'forbidden'

// Public project summaries are curated independently from account grants.
const projectIds = new Set(['pilgrimage', 'feelmyrythm', 'garak', 'vue', 'dukkeobi', 'ddit-finalproject', 'react'])
const endpoint = '/sso/user/api/applications'
export const loginHref = (destination: 'home' | 'works' = 'works') => {
  const target = destination === 'home' ? '/' : window.location.pathname === '/index.html' ? '/index.html#works' : '/#works'
  return '/sso/?' + new URLSearchParams({ rd: new URL(target, window.location.origin).href })
}
const invalidResponse = '서비스 목록 응답을 확인할 수 없습니다.'
const internalPath = /^\/[a-z][a-z0-9-]{0,47}\/$/
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

class RequestError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

function isEntry(value: unknown): value is Entry {
  return isRecord(value) && typeof value.id === 'string' && typeof value.title === 'string'
    && typeof value.description === 'string' && typeof value.href === 'string'
    && (internalPath.test(value.href) || value.href.startsWith('https://'))
}

function parseCatalog(value: unknown): Catalog {
  if (!isRecord(value) || !Array.isArray(value.entries) || !value.entries.every(isEntry)
    || !Array.isArray(value.accessibleApplicationIds) || !value.accessibleApplicationIds.every((id) => typeof id === 'string')
    || typeof value.revision !== 'string' || typeof value.canManage !== 'boolean'
    || (value.role !== 'user' && value.role !== 'admin' && value.role !== 'chief-admin')
    || (value.redirect != null && (typeof value.redirect !== 'string' || !internalPath.test(value.redirect)))) {
    throw new Error(invalidResponse)
  }
  return {
    entries: value.entries, accessibleApplicationIds: value.accessibleApplicationIds, revision: value.revision,
    canManage: value.canManage, role: value.role, redirect: value.redirect,
  }
}

// A standalone dev server answers an unserved API path with its HTML entry point.
// The branch-bound build flag keeps that static preview exclusive to local builds.
const standalone = Symbol('standalone')
async function requestJson(path: string, init?: RequestInit, allowLocalPreview = false): Promise<unknown> {
  const response = await fetch(path, {
    credentials: 'same-origin', cache: 'no-store', ...init,
    signal: init?.signal ?? AbortSignal.timeout(15000),
    headers: { Accept: 'application/json, text/html;q=0.1', ...init?.headers },
  })
  if (response.redirected || response.status === 401) {
    throw new RequestError(401, '서비스 목록을 보려면 다시 로그인해 주세요.')
  }
  if (response.status === 403) throw new RequestError(403, '현재 계정의 접근 권한을 확인해 주세요.')
  const type = response.headers.get('content-type') || ''
  if (__LOCAL_PORTFOLIO__ && allowLocalPreview && response.ok && type.includes('text/html')) return standalone
  if (!type.includes('application/json')) throw new RequestError(response.status, '서비스 목록을 불러오지 못했습니다.')
  const data: unknown = await response.json()
  if (!response.ok) {
    throw new RequestError(response.status, isRecord(data) && typeof data.message === 'string'
      ? data.message : '서비스 요청을 처리하지 못했습니다.')
  }
  return data
}

function visibleApplications(defaultApps: App[], catalog: Catalog): App[] {
  const permitted = new Set(catalog.accessibleApplicationIds)
  const byId = new Map(defaultApps.map((app) => [app.id, app]))
  for (const entry of catalog.entries) {
    const source = byId.get(entry.id)
    byId.set(entry.id, {
      ...(source ?? { status: 'registered', tags: ['App'], color: '#168fa6', icon: '↗' }),
      ...entry, external: !entry.href.startsWith('/'),
    })
  }
  const titles = new Set<string>()
  const duplicates = new Set<string>()
  for (const { title } of byId.values()) {
    if (titles.has(title)) duplicates.add(title)
    titles.add(title)
  }
  return [...byId.values()].filter((app) => app.external || permitted.has(app.id))
    .map((app) => duplicates.has(app.title)
      ? { ...app, disambiguator: app.external ? app.id : app.href } : app)
}

export function useApplicationCatalog(defaultApps: App[]) {
  // Only the signed-in HTML opts into account requests. The API authorizes every read.
  const portfolio = document.documentElement.dataset.view !== 'portal'
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [status, setStatus] = useState<Status>(portfolio ? 'portfolio' : 'loading')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (portfolio) return
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort('timeout'), 15000)
    const hide = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      controller.abort()
      flushSync(() => { setCatalog(null); setStatus('loading'); setError('') })
    }
    const restore = (event: PageTransitionEvent) => { if (event.persisted) setAttempt((n) => n + 1) }
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', restore)
    setCatalog(null)
    setStatus('loading')
    setError('')
    requestJson(endpoint, { signal: controller.signal }, true).then((value) => {
      if (controller.signal.aborted) return
      if (value === standalone) {
        setStatus('local')
        return
      }
      const result = parseCatalog(value)
      setCatalog(result)
      setStatus('ready')
      if (result.redirect && ['/', '/index.html'].includes(window.location.pathname)) {
        window.location.replace(result.redirect)
      }
    }).catch((cause: unknown) => {
      if (controller.signal.aborted && controller.signal.reason !== 'timeout') return
      setStatus(cause instanceof RequestError && cause.status === 401 ? 'signed-out'
        : cause instanceof RequestError && cause.status === 403 ? 'forbidden' : 'error')
      setError(cause instanceof RequestError ? cause.message : '서비스 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.')
    }).finally(() => window.clearTimeout(timeout))
    return () => {
      window.clearTimeout(timeout)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', restore)
      controller.abort()
    }
  }, [attempt, portfolio])
  const applications = useMemo(() => {
    if (status === 'portfolio') return defaultApps.filter((app) => projectIds.has(app.id))
    if (status === 'local') return defaultApps
    return catalog ? visibleApplications(defaultApps, catalog) : []
  }, [defaultApps, catalog, status])
  return { applications, catalog, setCatalog, status, error, retry: () => setAttempt((n) => n + 1) }
}

export type ApplicationCatalogState = ReturnType<typeof useApplicationCatalog>

export function CatalogFeedback({ directory, announce = false }: { directory: ApplicationCatalogState; announce?: boolean }) {
  const { status, error, retry } = directory
  const role = announce ? 'status' : undefined
  if (status === 'loading') return <p role={role} className="works-feedback">이용 가능한 서비스를 불러오는 중…</p>
  if (__LOCAL_PORTFOLIO__ && status === 'local') {
    return <p className="works-feedback">단독 미리보기입니다. 내 정보, 내부 서비스와 블로그는 별도 서버를 연결해야 열립니다.</p>
  }
  if (!error) return null

  return <div className="works-feedback" role={role}>
    <span>{error}</span>
    {status === 'signed-out' && <a href={loginHref()} tabIndex={0}>다시 로그인</a>}
    {status === 'forbidden' && <a href="/sso/user/" tabIndex={0}>내 정보</a>}
    <button type="button" onClick={retry}>다시 시도</button>
  </div>
}

const emptyEntry: Entry = { id: '', title: '', href: '', description: '' }
type Phase = '로그인 확인 중' | '등록 요청 전송 중' | '등록 결과 확인 중'

function canonicalHref(input: string) {
  const url = new URL(input, 'https://bonifacio.work')
  return ['bonifacio.work', 'www.bonifacio.work'].includes(url.hostname) ? url.pathname : url.href
}

interface AddApplicationProps {
  catalog: Catalog
  onSave: (value: Catalog) => void
  onView: (id: string) => void
}

export function AddApplication({ catalog, onSave, onView }: AddApplicationProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const operation = useRef<AbortController | null>(null)
  const [phase, setPhase] = useState<Phase | null>(null)
  const [draft, setDraft] = useState(emptyEntry)
  const [pending, setPending] = useState(false)
  const [loginRequired, setLoginRequired] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState<Entry | null>(null)

  useEffect(() => () => operation.current?.abort(), [])
  if (!catalog.canManage) return null

  function closeDraft() {
    setPending(false)
    setLoginRequired(false)
    setDraft(emptyEntry)
    setError('')
    dialog.current?.close()
  }

  function cancel() {
    if (operation.current) {
      operation.current.abort()
      operation.current = null
      setPhase(null)
      setError(pending
        ? '대기를 중단했습니다. 서버에 등록됐을 수 있으니 결과를 확인해 주세요.'
        : '확인을 중단했습니다. 입력한 내용은 이 창에 남아 있습니다.')
      return
    }
    closeDraft()
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (operation.current) return
    const entry = { ...draft, title: draft.title.trim(), description: draft.description.trim() }
    if (!entry.title) {
      setError('앱 이름을 입력해 주세요.')
      return
    }
    const controller = new AbortController()
    operation.current = controller
    const signal = () => AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])
    let sent = pending
    setError('')

    // Only the explicit initial submission may send a POST. After interruption
    // or sign-in, compare the original draft with a freshly authorized catalog.
    function reconcile(updated: Catalog) {
      if (controller.signal.aborted) return
      onSave(updated)
      setPending(false)
      setLoginRequired(false)
      if (!updated.canManage) {
        closeDraft()
        return
      }
      if (!sent) {
        setError('등록 권한을 확인했습니다. 내용을 확인한 뒤 추가를 눌러 주세요.')
        return
      }
      const href = canonicalHref(entry.href)
      const byId = updated.entries.find((app) => app.id === entry.id)
      const byUrl = updated.entries.find((app) => app.href === href)
      if (byId && byId === byUrl && byId.title === entry.title && byId.description === entry.description) {
        setSaved(byId)
        closeDraft()
      } else if (byId || byUrl) {
        const duplicate = byId && byUrl ? '식별자와 주소가' : byId ? '식별자가' : '주소가'
        setError('이미 사용하는 ' + duplicate + ' 있습니다. 다른 값을 입력해 주세요.')
      } else {
        setError(updated.revision !== catalog.revision
          ? '다른 앱이 먼저 등록되어 목록을 갱신했습니다. 입력한 식별자와 주소로 다시 추가할 수 있습니다.'
          : '현재 목록에 입력한 앱이 없습니다. 내용을 확인한 뒤 다시 추가해 주세요.')
      }
    }

    async function checkResult() {
      setPhase('등록 결과 확인 중')
      reconcile(parseCatalog(await requestJson(endpoint, { signal: signal() })))
    }

    try {
      if (loginRequired || sent) {
        await checkResult()
        return
      }
      setPhase('로그인 확인 중')
      const session = await requestJson('/sso/user/api/session', { signal: signal() })
      if (controller.signal.aborted) return
      if (!isRecord(session) || !isRecord(session.profile) || session.profile.username !== 'cks'
        || typeof session.csrfToken !== 'string' || !session.csrfToken) {
        throw new RequestError(401, '등록 권한을 확인할 수 없습니다.')
      }
      setPhase('등록 요청 전송 중')
      setPending(true)
      sent = true
      try {
        const result = await requestJson(endpoint, {
          method: 'POST', signal: signal(),
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': session.csrfToken, 'If-Match': catalog.revision },
          body: JSON.stringify(entry),
        })
        reconcile(parseCatalog(result))
      } catch (cause) {
        if (controller.signal.aborted) return
        if (cause instanceof RequestError && cause.status >= 400 && cause.status < 500 && cause.status !== 409) {
          if (cause.status !== 401 && cause.status !== 403) setPending(false)
          throw cause
        }
        await checkResult()
      }
    } catch (cause) {
      if (controller.signal.aborted) return
      if (cause instanceof RequestError && (cause.status === 401 || cause.status === 403)) {
        setLoginRequired(true)
        setError(sent
          ? '앱 등록 여부를 확인하려면 등록 권한이 있는 계정으로 다시 로그인해 주세요.'
          : '앱을 추가하려면 등록 권한이 있는 계정으로 다시 로그인해 주세요.')
      } else {
        setError(cause instanceof RequestError && cause.status >= 400 && cause.status < 500
          ? cause.message : sent ? '등록됐을 수 있습니다. 결과를 다시 확인해 주세요.' : '로그인을 확인하지 못했습니다. 다시 시도해 주세요.')
      }
    } finally {
      if (operation.current === controller) {
        operation.current = null
        setPhase(null)
      }
    }
  }

  const field = (name: keyof Entry) => ({
    name, value: draft[name], readOnly: !!phase || pending,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setDraft({ ...draft, [name]: event.target.value })
      setError('')
    },
  })
  const canView = saved && (saved.href.startsWith('https://') || catalog.accessibleApplicationIds.includes(saved.id))
  return <div className="application-catalog">
    <button type="button" className="application-add" onClick={() => { setSaved(null); dialog.current?.showModal() }} aria-label="앱 추가">＋ <span>앱 추가</span></button>
    {saved && <div className="application-receipt">
      <p role="status">‘{saved.title}’({saved.id}) 등록을 확인했습니다.
        {saved.href.startsWith('/') && ' 서비스 연결은 별도로 준비하고 사용자 관리에서 접근 권한을 배정해 주세요.'}
      </p>
      {canView && <button type="button" onClick={() => onView(saved.id)}>등록한 카드 보기</button>}
    </div>}
    <dialog ref={dialog} className="application-dialog" aria-labelledby="add-application-title"
      onCancel={(event) => { event.preventDefault(); cancel() }}>
      <form onSubmit={submit} autoComplete="off">
        <h2 id="add-application-title">앱 추가</h2>
        {!loginRequired && <>
          <label>앱 이름<input {...field('title')} autoFocus required maxLength={80} placeholder="Pongdang" /></label>
          <p>같은 이름도 등록할 수 있습니다. 경로나 식별자로 구분합니다.</p>
          <label>식별자<input {...field('id')} required maxLength={48} pattern="[a-z][a-z0-9\-]*" placeholder="my-app" /></label>
          <label>URL<input {...field('href')} required maxLength={2048} placeholder="/my-app/ 또는 https://example.com/" /></label>
          <p>내부 앱은 /my-app/ 형태로 등록해 주세요. 실제 서비스 연결과 사용자별 권한 배정은 별도로 진행합니다. 외부 HTTPS 주소는 링크로만 등록됩니다.</p>
          <label>설명<textarea {...field('description')} maxLength={500} rows={3} /></label>
        </>}
        {error && <p role="alert">{error}</p>}
        {loginRequired && <p>
          <a href={loginHref()} target="_blank" rel="noopener noreferrer" tabIndex={0}>다시 로그인 (새 탭)</a>
          {' '}후 이 창으로 돌아와 확인해 주세요. 입력한 내용은 이 창에서만 보관합니다.
        </p>}
        <div className="application-dialog-actions">
          {phase && <p role="status">{phase}…</p>}
          <button type="button" onClick={cancel}>{phase ? '대기 중단' : '취소'}</button>
          <button type="submit" disabled={!!phase}>{loginRequired ? '로그인 후 확인' : pending ? '등록 결과 확인' : '추가'}</button>
        </div>
      </form>
    </dialog>
  </div>
}
