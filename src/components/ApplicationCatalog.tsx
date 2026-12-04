import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import type { App } from '../types/app'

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
type Status = 'loading' | 'local' | 'ready' | 'error' | 'signed-out' | 'forbidden'

const endpoint = '/sso/user/api/applications'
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
      ...(source ?? { status: 'live', tags: ['App'], color: '#168fa6', icon: '↗' }),
      ...entry, external: !entry.href.startsWith('/'),
    })
  }
  return [...byId.values()].filter((app) => app.external || permitted.has(app.id))
}

export function useApplicationCatalog(defaultApps: App[]) {
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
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
  }, [attempt])
  const applications = useMemo(() => {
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
  if (!error) return null

  const returnPath = window.location.pathname === '/index.html' ? '/index.html#works' : '/#works'
  const loginHref = '/sso/?' + new URLSearchParams({ rd: new URL(returnPath, window.location.origin).href })
  return <div className="works-feedback" role={role}>
    <span>{error}</span>
    {status === 'signed-out' && <a href={loginHref}>다시 로그인</a>}
    {status === 'forbidden' && <a href="/sso/user/">내 정보</a>}
    <button type="button" onClick={retry}>다시 시도</button>
  </div>
}

export function AddApplication({ catalog, onSave }: { catalog: Catalog; onSave: (value: Catalog) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  if (!catalog.canManage) return null

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    const field = (name: string) => String(values.get(name) ?? '')
    const entry = { id: field('id'), href: field('href'), title: field('title').trim(), description: field('description').trim() }
    let sent = false
    function finish(updated: Catalog, message: string) {
      onSave(updated)
      form.reset()
      dialog.current?.close()
      setSaved(message)
    }
    setBusy(true)
    setError('')
    try {
      const session = await requestJson('/sso/user/api/session')
      if (!isRecord(session) || typeof session.csrfToken !== 'string' || !session.csrfToken) {
        throw new Error('로그인 정보를 확인하지 못했습니다. 다시 로그인해 주세요.')
      }
      sent = true
      const result = await requestJson(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': session.csrfToken, 'If-Match': catalog.revision },
        body: JSON.stringify(entry),
      })
      if (!dialog.current) return
      finish(parseCatalog(result), '앱을 등록했습니다. 내부 앱 권한은 SSO 계정 관리에서 설정할 수 있습니다.')
    } catch (error) {
      if (!dialog.current) return
      // The write may have committed before the browser lost its response.
      // Reconcile against the persisted catalog without issuing another POST.
      const uncertain = !(error instanceof RequestError) || error.status === 409 || error.status >= 500 || error.status < 400
      if (sent && uncertain) {
        try {
          const updated = parseCatalog(await requestJson(endpoint))
          if (!dialog.current) return
          const url = new URL(entry.href, 'https://bonifacio.work')
          const href = ['bonifacio.work', 'www.bonifacio.work'].includes(url.hostname) ? url.pathname : url.href
          if (updated.entries.some((app) => app.id === entry.id && app.href === href
            && app.title === entry.title && app.description === entry.description)) {
            finish(updated, '입력한 앱이 서비스 목록에 등록된 것을 확인했습니다.')
          } else {
            onSave(updated)
            setError('목록을 다시 확인했습니다. 식별자와 주소를 확인한 뒤 다시 추가해 주세요.')
          }
        } catch {
          setError('등록 여부를 확인하지 못했습니다. 서비스 목록을 새로고침해 확인해 주세요.')
        }
      } else {
        setError(error instanceof RequestError ? error.message : '계정 정보를 확인하지 못했습니다. 다시 시도해 주세요.')
      }
    }
    finally { setBusy(false) }
  }

  return <div className="application-catalog">
    <button type="button" className="application-add" onClick={() => { setError(''); dialog.current?.showModal() }} aria-label="앱 추가">＋ <span>앱 추가</span></button>
    {saved && <p role="status">{saved}</p>}
    <dialog ref={dialog} className="application-dialog" aria-labelledby="add-application-title" onCancel={(event) => { if (busy) event.preventDefault() }}>
      <form onSubmit={submit}>
        <h2 id="add-application-title">앱 추가</h2>
        <label>앱 이름<input name="title" autoFocus required maxLength={80} placeholder="Pongdang" /></label>
        <label>식별자<input name="id" required maxLength={48} pattern="[a-z][a-z0-9\-]*" placeholder="my-app" /></label>
        <label>URL<input name="href" required maxLength={2048} placeholder="/my-app/ 또는 https://example.com/" /></label>
        <p>내부 앱은 /앱/ 주소로 등록하면 SSO 접근권한 목록에도 추가됩니다. 외부 HTTPS 주소는 링크로 등록됩니다.</p>
        <label>설명<textarea name="description" maxLength={500} rows={3} /></label>
        {error && <p role="alert">{error}</p>}
        <div className="application-dialog-actions">
          <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>취소</button>
          <button type="submit" disabled={busy}>{busy ? '저장 중…' : '추가'}</button>
        </div>
      </form>
    </dialog>
  </div>
}
