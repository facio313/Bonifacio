import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import './content-editor.css'
import type {
  AnchorHTMLAttributes,
  CSSProperties,
  ElementType,
  HTMLAttributes,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  ReactNode,
} from 'react'

const CONTENT_STORAGE_PREFIX = 'bonifacio.content.v1'

type ContentOverrides = Record<string, string>

interface ActiveField {
  contentKey: string
  label: string
  defaultValue: string
  value: string
  multiline: boolean
  validate?: (value: string) => string | null
  preview?: (value: string) => string | null
  returnFocus: HTMLElement | null
}

interface ContentEditorContextValue {
  editorAuthorized: boolean
  editMode: boolean
  overrides: ContentOverrides
  changedCount: number
  storageIssue: StorageIssue
  toggleEditMode: () => void
  openEditor: (field: ActiveField) => void
  resetAll: () => Promise<void>
}

const ContentEditorContext = createContext<ContentEditorContextValue | null>(null)

const emptyOverrides = (): ContentOverrides => Object.create(null) as ContentOverrides

type StorageIssue = null | 'corrupt' | 'unavailable' | 'busy' | 'cleanup'
const storageMessages = {
  corrupt: '이 브라우저의 수정 내용을 읽을 수 없어 원본을 그대로 보존했습니다. 도구에서 초기화한 후 저장할 수 있습니다.',
  unavailable: '브라우저 저장소를 사용할 수 없습니다. 저장 공간과 설정을 확인한 뒤 다시 시도해 주세요.',
  busy: '다른 탭에서 같은 문구를 저장 중입니다. 최신 문구를 확인하고 다시 시도해 주세요.',
  cleanup: '기본값으로 복원했지만 이전 자료 일부가 이 브라우저에 남았습니다. 전체 복원으로 정리를 다시 시도해 주세요.',
}

const generationKey = '$generation'
interface StoredContent {
  overrides: ContentOverrides
  generation: string
  issue: StorageIssue
}
function fieldKeys(storageKey: string) {
  // Usernames never contain a colon. A prefix match cannot include a different account.
  return Object.keys(window.localStorage).filter((key) => key.startsWith(storageKey + ':'))
}

// The legacy account JSON is a read-only baseline. A field overrides only its
// own key. JSON null restores the default even when the baseline has a value.
function readContent(storageKey: string): StoredContent {
  const invalid: StoredContent = { overrides: emptyOverrides(), generation: '', issue: 'corrupt' }
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? '{}')
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return invalid
    const overrides = emptyOverrides()
    let generation = 'initial'
    for (const [key, value] of Object.entries(parsed)) {
      if (!key || typeof value !== 'string') return invalid
      if (key === generationKey) {
        if (!value || value.includes(':')) return invalid
        generation = value
      } else overrides[key] = value
    }

    const prefix = storageKey + ':' + generation + ':'
    for (const key of fieldKeys(storageKey)) {
      if (!key.startsWith(prefix)) continue
      const contentKey = key.slice(prefix.length)
      const raw = window.localStorage.getItem(key)
      if (raw === null) continue
      const value: unknown = JSON.parse(raw)
      if (!contentKey || (value !== null && typeof value !== 'string')) return invalid
      if (value === null) delete overrides[contentKey]
      else overrides[contentKey] = value
    }
    return { overrides, generation, issue: null }
  } catch (error) {
    return error instanceof SyntaxError ? invalid : { ...invalid, issue: 'unavailable' }
  }
}

function validateText(contentKey: string, value: string) {
  if (!value.trim() && !contentKey.endsWith('.description')) return '표시할 문구를 입력해 주세요.'
  if (contentKey === 'contact.email' && !/^[^\s@?:#<>/]+@[^\s@?:#<>/.]+(?:\.[^\s@?:#<>/.]+)+$/u.test(value.trim())) {
    return '받는 사람의 이메일 주소를 입력해 주세요.'
  }
  return null
}

const hasOverride = (overrides: ContentOverrides, contentKey: string) =>
  Object.prototype.hasOwnProperty.call(overrides, contentKey)

const useContentEditor = () => {
  const context = useContext(ContentEditorContext)
  if (!context) {
    throw new Error('Content editor components must be used inside ContentEditorProvider.')
  }
  return context
}

export interface ContentEditorProviderProps {
  eligible: boolean
  children: ReactNode
}

export function ContentEditorProvider({ children, eligible }: ContentEditorProviderProps) {
  const [verified, setEditorAuthorized] = useState(false)
  const [storageKey, setStorageKey] = useState<string | null>(null)
  const [overrides, setOverrides] = useState<ContentOverrides>(emptyOverrides)
  const [storageIssue, setStorageIssue] = useState<StorageIssue>(null)
  const activeStorage = useRef<string | null>(null)
  const [editMode, setEditMode] = useState(false)
  const [activeField, setActiveField] = useState<ActiveField | null>(null)

  const editorAuthorized = eligible && verified

  useEffect(() => {
    if (!eligible) {
      setEditorAuthorized(false)
      setStorageKey(null)
      setEditMode(false)
      setActiveField(null)
      setOverrides(emptyOverrides())
      setStorageIssue(null)
      return
    }
    if (typeof window === 'undefined') return undefined
    const controller = new AbortController()

    const authorize = async () => {
      try {
        const response = await window.fetch('/sso/admin/api/editor-access', {
          cache: 'no-store',
          credentials: 'same-origin',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        })
        if (!response.ok) throw new Error('content editor authorization failed')
        const payload: unknown = await response.json()
        if (
          !payload
          || typeof payload !== 'object'
          || !('canEditContent' in payload)
          || payload.canEditContent !== true
          || !('subject' in payload)
          || typeof payload.subject !== 'string'
          || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(payload.subject)
        ) throw new Error('content editor authorization denied')
        if (controller.signal.aborted) return
        const verifiedStorageKey = `${CONTENT_STORAGE_PREFIX}.${payload.subject}`
        const initialContent = readContent(verifiedStorageKey)
        activeStorage.current = verifiedStorageKey
        setOverrides(initialContent.overrides)
        setStorageIssue(initialContent.issue)
        setStorageKey(verifiedStorageKey)
        setEditorAuthorized(true)
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
        setEditorAuthorized(false)
        setEditMode(false)
        setActiveField(null)
        setOverrides(emptyOverrides())
        setStorageIssue(null)
        setStorageKey(null)
      }
    }

    void authorize()
    return () => {
      activeStorage.current = null
      controller.abort()
    }
  }, [eligible])

  useEffect(() => {
    if (!editorAuthorized || !storageKey || typeof window === 'undefined') return undefined

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== storageKey && !event.key.startsWith(storageKey + ':')) return
      const current = readContent(storageKey)
      if (!current.issue) setOverrides(current.overrides)
      setStorageIssue(current.issue)
    }

    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [editorAuthorized, storageKey])

  const toggleEditMode = useCallback(() => {
    if (!editorAuthorized) return
    setActiveField(null)
    setEditMode((current) => !current)
  }, [editorAuthorized])

  const openEditor = useCallback((field: ActiveField) => {
    if (!editorAuthorized) return
    setActiveField(field)
  }, [editorAuthorized])

  // Re-read at commit. WebKit can still expose another tab's previous snapshot
  // immediately after a lock is released, so never write unrelated fields.
  const updateStorage = useCallback(async (field?: ActiveField, value?: string, expected?: string) => {
    if (!editorAuthorized || !storageKey) return
    const write = () => {
      if (activeStorage.current !== storageKey) return
      const current = readContent(storageKey)
      if (current.issue && (field || current.issue !== 'corrupt')) {
        setStorageIssue(current.issue)
        return
      }

      const next = current.overrides
      if (field) {
        const latest = next[field.contentKey] ?? field.defaultValue
        if (latest !== expected) {
          setOverrides(next)
          setStorageIssue(null)
          return
        }
        const replacement = value === field.defaultValue ? null : value
        const key = storageKey + ':' + current.generation + ':' + field.contentKey
        window.localStorage.setItem(key, JSON.stringify(replacement))
        if (replacement == null) delete next[field.contentKey]
        else next[field.contentKey] = replacement
        setOverrides(next)
        setStorageIssue(null)
        setActiveField(null)
      } else {
        const warning = current.issue === 'corrupt'
          ? '읽을 수 없는 원본을 삭제하고 모든 문구를 초기화할까요? 이 작업은 되돌릴 수 없습니다.'
          : '이 계정이 이 브라우저에서 수정한 문구 ' + Object.keys(next).length + '개를 모두 복원할까요?'
        if (!window.confirm(warning)) return
        // A single successful write retires all old keys. A failed write
        // leaves the original JSON and all field values intact.
        const retired = fieldKeys(storageKey)
        window.localStorage.setItem(storageKey, JSON.stringify({ [generationKey]: crypto.randomUUID() }))
        setOverrides(emptyOverrides())
        setStorageIssue(null)
        try {
          for (const key of retired) window.localStorage.removeItem(key)
        } catch {
          setStorageIssue('cleanup')
        }
      }
    }
    const reportStorageError = () => {
      if (activeStorage.current === storageKey) setStorageIssue('unavailable')
    }
    const commit = () => {
      // Firefox reports uncaught errors from a Web Locks callback even when
      // the caller handles the rejected request. Handle write failures here.
      try {
        write()
      } catch {
        reportStorageError()
      }
    }
    try {
      if (!navigator.locks) commit()
      else if (!field) await navigator.locks.request(storageKey, commit)
      else await navigator.locks.request(storageKey + ':' + field.contentKey, { ifAvailable: true }, async (lock) => {
        if (!lock) {
          if (activeStorage.current === storageKey) setStorageIssue('busy')
          return
        }
        await navigator.locks.request(storageKey, { mode: 'shared' }, commit)
      })
    } catch {
      reportStorageError()
    }
  }, [editorAuthorized, storageKey])

  const resetAll = useCallback(() => updateStorage(), [updateStorage])

  const contextValue = useMemo<ContentEditorContextValue>(
    () => ({
      editorAuthorized,
      editMode: editorAuthorized && editMode,
      overrides: editorAuthorized ? overrides : emptyOverrides(),
      changedCount: editorAuthorized ? Object.keys(overrides).length : 0,
      storageIssue,
      toggleEditMode,
      openEditor,
      resetAll,
    }),
    [editorAuthorized, editMode, openEditor, overrides, resetAll, storageIssue, toggleEditMode],
  )

  return (
    <ContentEditorContext.Provider value={contextValue}>
      {children}
      {editorAuthorized && activeField ? (
        <ContentEditorDialog
          key={activeField.contentKey}
          field={activeField}
          onCancel={() => setActiveField(null)}
          onSave={(nextValue, expected) => updateStorage(activeField, nextValue, expected)}
        />
      ) : null}
    </ContentEditorContext.Provider>
  )
}

const toolbarStyle: CSSProperties = {
  zIndex: 40,
  display: 'grid',
  gap: 10,
  width: 'fit-content',
  maxWidth: 'calc(100vw - 32px)',
  border: '1px solid rgba(20, 20, 20, 0.18)',
  borderRadius: 14,
  background: 'rgba(255, 255, 255, 0.96)',
  color: '#171717',
  boxShadow: '0 16px 50px rgba(0, 0, 0, 0.2)',
  fontFamily: 'var(--font-sans), system-ui, sans-serif',
  fontSize: 13,
  lineHeight: 1.4,
  backdropFilter: 'blur(10px)',
}

const toolbarButtonStyle: CSSProperties = {
  minHeight: 38,
  padding: '8px 12px',
  border: '1px solid rgba(20, 20, 20, 0.24)',
  borderRadius: 9,
  background: '#171717',
  color: '#fff',
  font: 'inherit',
  fontWeight: 700,
  cursor: 'pointer',
}

export function ContentEditorToolbar() {
  const { changedCount, editorAuthorized, editMode, resetAll, storageIssue, toggleEditMode } = useContentEditor()
  const [expanded, setExpanded] = useState(false)
  if (!editorAuthorized) return null
  const corrupt = storageIssue === 'corrupt'
  const showNotice = !!storageIssue || (editMode && expanded)

  return (
    <aside
      className={'content-editor-toolbar' + (editMode ? ' content-editor-toolbar--active' : '')}
      style={{ ...toolbarStyle, padding: editMode || showNotice ? 6 : 0 }}
      aria-label="페이지 텍스트 편집 도구"
    >
      <div className="content-editor-toolbar__actions">
        <button
          className="content-editor-toolbar__toggle"
          type="button"
          aria-pressed={editMode}
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true })
            setExpanded(false)
            toggleEditMode()
          }}
          style={{ ...toolbarButtonStyle, minHeight: 44 }}
        >
          {editMode ? '수정 끝내기' : '텍스트 수정'}
        </button>
        {editMode && <>
          <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? '안내 접기' : '저장 안내'}
          </button>
          <button
            className="content-editor-toolbar__reset"
            type="button"
            disabled={!corrupt && storageIssue !== 'cleanup' && !changedCount}
            onClick={resetAll}
          >
            {corrupt ? '초기화' : '전체 복원'}
          </button>
        </>}
      </div>
      {showNotice && <div className="content-editor-toolbar__notice">
        {expanded && <p>문구나 연필을 누른 뒤 저장하면 이 브라우저에서 이 계정에만 적용됩니다. 변경 {changedCount}개</p>}
        {storageIssue && <p role="alert">{storageMessages[storageIssue]}</p>}
      </div>}
    </aside>
  )
}

export function useContentOverrides(): Readonly<ContentOverrides> {
  return useContentEditor().overrides
}

export function useEditableValue(contentKey: string, defaultValue: string): string {
  const { overrides } = useContentEditor()
  const value = overrides[contentKey]
  return value !== undefined && !validateText(contentKey, value) ? value : defaultValue
}

export function useContentEditMode(): boolean {
  return useContentEditor().editMode
}

export interface EditableLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  editingAs?: 'div' | 'span'
}

export function EditableLink({
  children,
  editingAs = 'span',
  ...linkProps
}: EditableLinkProps) {
  const editMode = useContentEditMode()
  if (!editMode && linkProps.href && linkProps.href !== '#') return <a tabIndex={0} {...linkProps}>{children}</a>

  const {
    'aria-label': ariaLabel,
    download,
    href,
    hrefLang,
    onClick,
    ping,
    referrerPolicy,
    rel,
    target,
    type,
    ...editingProps
  } = linkProps
  void ariaLabel
  void download
  void href
  void hrefLang
  void onClick
  void ping
  void referrerPolicy
  void rel
  void target
  void type

  const style = { ...editingProps.style, cursor: 'default' }
  if (editingAs === 'div') {
    return (
      <div {...(editingProps as HTMLAttributes<HTMLDivElement>)} style={style}>
        {children}
      </div>
    )
  }
  return (
    <span {...(editingProps as HTMLAttributes<HTMLSpanElement>)} style={style}>
      {children}
    </span>
  )
}

export interface EditableTextProps {
  contentKey: string
  label: string
  defaultValue: string
  as?: ElementType
  multiline?: boolean
  className?: string
  style?: CSSProperties
  render?: (value: string) => ReactNode
  validate?: (value: string) => string | null
  preview?: (value: string) => string | null
}

const pencilStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 22,
  height: 22,
  marginInlineStart: 7,
  border: '1px solid currentColor',
  borderRadius: 999,
  background: '#fff4c2',
  color: '#171717',
  fontFamily: 'var(--font-sans), system-ui, sans-serif',
  fontSize: 12,
  fontStyle: 'normal',
  fontWeight: 800,
  lineHeight: 1,
  verticalAlign: 2,
}

export function EditableText({
  contentKey,
  label,
  defaultValue,
  as: Tag = 'span',
  multiline = false,
  className = '',
  style,
  render,
  validate,
  preview,
}: EditableTextProps) {
  const { editMode, openEditor, overrides } = useContentEditor()
  const value = useEditableValue(contentKey, defaultValue)
  const modified = hasOverride(overrides, contentKey)

  const startEditing = (returnFocus: HTMLElement) => {
    openEditor({
      contentKey,
      label,
      defaultValue,
      value,
      multiline,
      validate,
      preview,
      returnFocus,
    })
  }

  const handleClickCapture = (event: ReactMouseEvent<HTMLElement>) => {
    if (!editMode) return
    event.preventDefault()
    event.stopPropagation()
    startEditing(event.currentTarget)
  }

  const handleAuxClickCapture = (event: ReactMouseEvent<HTMLElement>) => {
    if (!editMode) return
    event.preventDefault()
    event.stopPropagation()
  }

  const handleKeyDownCapture = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (!editMode || (event.key !== 'Enter' && event.key !== ' ')) return
    event.preventDefault()
    event.stopPropagation()
    startEditing(event.currentTarget)
  }

  const classes = [
    'content-editor-editable',
    editMode ? 'content-editor-editable--active' : '',
    modified ? 'content-editor-editable--modified' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <Tag
      className={classes}
      style={{
        ...(multiline ? { whiteSpace: 'pre-line' as const } : null),
        ...(editMode
          ? {
              cursor: 'pointer',
              outline: '2px dashed rgba(181, 105, 0, 0.68)',
              outlineOffset: 3,
            }
          : null),
        ...style,
      }}
      data-content-key={contentKey}
      data-content-modified={modified ? 'true' : undefined}
      role={editMode ? 'button' : undefined}
      tabIndex={editMode ? 0 : undefined}
      aria-label={editMode && !value ? `${label} 수정` : undefined}
      aria-description={editMode ? `${label} 수정` : undefined}
      onFocus={editMode ? (event: React.FocusEvent<HTMLElement>) => {
        if (!event.currentTarget.matches(':focus-visible')) return
        const toolbar = document.querySelector('.content-editor-toolbar')
        if (toolbar && event.currentTarget.getBoundingClientRect().top <= toolbar.getBoundingClientRect().bottom) {
          event.currentTarget.scrollIntoView({ block: 'center', behavior: 'instant' })
        }
      } : undefined}
      onClickCapture={handleClickCapture}
      onAuxClickCapture={handleAuxClickCapture}
      onKeyDownCapture={handleKeyDownCapture}
    >
      {render ? render(value) : value}
      {editMode ? (
        <span
          className="content-editor-editable__marker"
          style={pencilStyle}
          aria-hidden="true"
        >
          ✎
        </span>
      ) : null}
    </Tag>
  )
}

interface ContentEditorDialogProps {
  field: ActiveField
  onCancel: () => void
  onSave: (value: string, expected: string) => Promise<void>
}

const dialogStyle: CSSProperties = {
  width: 'min(560px, calc(100vw - 32px))',
  maxWidth: '100%',
  padding: 0,
  border: '1px solid rgba(20, 20, 20, 0.2)',
  borderRadius: 16,
  background: '#fff',
  color: '#171717',
  boxShadow: '0 24px 90px rgba(0, 0, 0, 0.38)',
  fontFamily: 'var(--font-sans), system-ui, sans-serif',
}

const fieldStyle: CSSProperties = {
  boxSizing: 'border-box',
  width: '100%',
  minHeight: 44,
  padding: '10px 12px',
  border: '1px solid #aaa',
  borderRadius: 8,
  background: '#fff',
  color: '#171717',
  font: 'inherit',
  fontSize: 16,
  lineHeight: 1.5,
}

function ContentEditorDialog({
  field,
  onCancel,
  onSave,
}: ContentEditorDialogProps) {
  const { storageIssue, overrides } = useContentEditor()
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const editorRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null)
  const [draft, setDraft] = useState(field.value)
  const [validationError, setValidationError] = useState<string | null>(null)
  const [copyStatus, setCopyStatus] = useState('')
  const [saving, setSaving] = useState(false)
  const composing = useRef(false)
  const latest = overrides[field.contentKey] ?? field.defaultValue
  const conflict = latest !== field.value
  const preview = field.preview?.(draft)
  const cancelRef = useRef(onCancel)
  cancelRef.current = onCancel
  const titleId = useId()
  const descriptionId = useId()
  const inputId = useId()

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    const fallbackSiblings: Array<{ element: HTMLElement; inert: boolean }> = []
    let fallbackKeyDown: ((event: KeyboardEvent) => void) | null = null

    try {
      if (!dialog.open) dialog.showModal()
    } catch {
      dialog.setAttribute('open', '')
      dialog.classList.add('content-editor-dialog--fallback')
      Array.from(dialog.parentElement?.children ?? []).forEach((sibling) => {
        if (sibling === dialog || !(sibling instanceof HTMLElement)) return
        fallbackSiblings.push({ element: sibling, inert: sibling.inert })
        sibling.inert = true
      })
      fallbackKeyDown = (event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          cancelRef.current()
          return
        }
        if (event.key !== 'Tab') return
        const focusable = Array.from(
          dialog.querySelectorAll<HTMLElement>(
            'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
          ),
        )
        if (focusable.length === 0) {
          event.preventDefault()
          return
        }
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first.focus()
        }
      }
      dialog.addEventListener('keydown', fallbackKeyDown)
    }

    editorRef.current?.focus()
    editorRef.current?.select()

    return () => {
      if (dialog.open) dialog.close()
      if (fallbackKeyDown) dialog.removeEventListener('keydown', fallbackKeyDown)
      fallbackSiblings.forEach(({ element, inert }) => {
        element.inert = inert
      })
      // Restore focus before the next keyboard action can select another field.
      if (field.returnFocus?.isConnected) field.returnFocus.focus()
    }
  }, [field.returnFocus])

  const handleEditorKeyDown = (
    event: ReactKeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) return
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      submitDraft()
    }
  }

  const submitDraft = async (action: 'save' | 'restore' | 'overwrite' = 'save') => {
    if (saving || composing.current || (conflict && action !== 'overwrite')) return
    const value = action === 'restore' ? field.defaultValue : draft.trim()
    const nextError = validateText(field.contentKey, value) ?? field.validate?.(value) ?? null
    setValidationError(nextError)
    if (nextError) {
      editorRef.current?.focus()
      return
    }
    setSaving(true)
    try { await onSave(value, latest) }
    finally { setSaving(false) }
  }

  const copyDraft = async () => {
    try {
      await navigator.clipboard.writeText(draft)
      setCopyStatus('입력한 문구를 복사했습니다.')
    } catch {
      editorRef.current?.focus()
      editorRef.current?.select()
      setCopyStatus('선택한 문구를 직접 복사해 주세요.')
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="content-editor-dialog"
      style={dialogStyle}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault()
        if (!saving) onCancel()
      }}
    >
      <form
        className="content-editor-dialog__form"
        method="dialog"
        onCompositionStart={() => { composing.current = true }}
        onCompositionEnd={() => { composing.current = false }}
        onSubmit={(event) => {
          event.preventDefault()
          submitDraft()
        }}
        style={{ display: 'grid', gap: 16, padding: 22 }}
      >
        <div className="content-editor-dialog__heading">
          <h2 id={titleId} style={{ margin: 0, fontSize: 20 }}>
            {field.label} 수정
          </h2>
          <p
            id={descriptionId}
            role={storageIssue ? 'alert' : undefined}
            style={{
              margin: '6px 0 0',
              color: storageIssue ? '#a32121' : '#626262',
              fontSize: 13,
              fontWeight: storageIssue ? 650 : 400,
            }}
          >
            {storageIssue ? storageMessages[storageIssue]
              : '저장 버튼 또는 Ctrl/Cmd + Enter로 저장하면 이 브라우저에서 이 계정에만 적용됩니다.'}
          </p>
        </div>

        <div className="content-editor-dialog__field" style={{ display: 'grid', gap: 7 }}>
          <label htmlFor={inputId} style={{ fontWeight: 700 }}>
            {field.label}
          </label>
          {field.multiline ? (
            <textarea
              ref={editorRef as React.RefObject<HTMLTextAreaElement | null>}
              id={inputId}
              value={draft}
              readOnly={saving}
              rows={7}
              aria-invalid={validationError ? 'true' : undefined}
              aria-describedby={validationError ? `${inputId}-error` : undefined}
              onChange={(event) => {
                setDraft(event.target.value)
                setValidationError(null)
                setCopyStatus('')
              }}
              onKeyDown={handleEditorKeyDown}
              style={{ ...fieldStyle, resize: 'vertical' }}
            />
          ) : (
            <input
              ref={editorRef as React.RefObject<HTMLInputElement | null>}
              id={inputId}
              type="text"
              value={draft}
              readOnly={saving}
              aria-invalid={validationError ? 'true' : undefined}
              aria-describedby={validationError ? `${inputId}-error` : undefined}
              onChange={(event) => {
                setDraft(event.target.value)
                setValidationError(null)
                setCopyStatus('')
              }}
              onKeyDown={handleEditorKeyDown}
              style={fieldStyle}
            />
          )}
          {preview && <p className="content-editor-preview">연결 주소 <strong>{preview}</strong></p>}
          {validationError ? (
            <p id={`${inputId}-error`} role="alert" style={{ margin: 0, color: '#a32121', fontSize: 13 }}>
              {validationError}
            </p>
          ) : null}
          {conflict && <div role="alert" className="content-editor-conflict">
            다른 탭에서 같은 문구를 수정했습니다. 입력한 내용과 비교한 뒤 선택해 주세요.
            <strong>다른 탭에 저장된 문구</strong>
            <span>{latest || '(빈 문구)'}</span>
            <div>
              <button type="button" onClick={() => submitDraft('overwrite')}
                disabled={saving || storageIssue === 'corrupt'} style={toolbarButtonStyle}>내 입력으로 덮어쓰기</button>
            </div>
          </div>}
          {storageIssue && <div>
            <button type="button" onClick={copyDraft} style={toolbarButtonStyle}>입력 복사</button>
            <p role="status">{copyStatus}</p>
          </div>}
        </div>

        <div
          className="content-editor-dialog__actions"
          style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 }}
        >
          {!conflict && <button
            className="content-editor-dialog__restore"
            type="button"
            onClick={() => submitDraft('restore')}
            disabled={saving || field.value === field.defaultValue || storageIssue === 'corrupt'}
            style={{
              ...toolbarButtonStyle,
              marginRight: 'auto',
              background: '#fff',
              color: '#171717',
              opacity: field.value === field.defaultValue ? 0.45 : 1,
              cursor: field.value === field.defaultValue ? 'not-allowed' : 'pointer',
            }}
          >
            기본값으로 복원
          </button>}
          <button
            className="content-editor-dialog__cancel"
            type="button"
            disabled={saving}
            onClick={onCancel}
            style={{ ...toolbarButtonStyle, background: '#fff', color: '#171717' }}
          >
            {conflict ? '다른 탭 값 유지' : '취소'}
          </button>
          {!conflict && <button
            className="content-editor-dialog__save"
            type="submit"
            disabled={saving || storageIssue === 'corrupt'}
            style={toolbarButtonStyle}
          >
            {storageIssue ? '다시 저장' : '저장'}
          </button>}
        </div>
      </form>
    </dialog>
  )
}
