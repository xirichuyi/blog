import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, ChevronDown, ImagePlus, Loader2, Lock, Plus, Settings2, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { MarkdownEditor } from './MarkdownEditor'
import { ConfirmDelete } from './ConfirmDelete'
import { ArticleColumn } from '@/components/article/ArticleColumn'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  adminGetPost,
  adminListPosts,
  type AdminPost,
  createCategory,
  createPost,
  createTag,
  deleteCategory,
  deletePost,
  deleteTag,
  listCategories,
  listTags,
  POST_STATUS,
  updatePost,
} from '@/services/admin'
import { imageUrl, type Category, type Tag } from '@/services/api'
import { uploadImageDirect } from '@/services/upload'
import './owner.css'

const STATUS_LABEL: Record<number, string> = {
  [POST_STATUS.Published]: '已发布',
  [POST_STATUS.Draft]: '草稿',
  [POST_STATUS.Private]: '私密',
  [POST_STATUS.Deleted]: '已隐藏',
}

interface LocalPostDraft {
  title: string
  content: string
  status: number
  categoryId: number | null
  coverUrl: string | null
  tagIds: number[]
  savedAt: number
}

type PostDraftContent = Omit<LocalPostDraft, 'savedAt'>

const EMPTY_DRAFT: PostDraftContent = {
  title: '',
  content: '',
  status: POST_STATUS.Draft,
  categoryId: null,
  coverUrl: null,
  tagIds: [],
}

function draftKey(id?: string): string {
  return `chuyi:post-draft:${id ?? 'new'}`
}

function draftSnapshot(draft: PostDraftContent): string {
  return JSON.stringify({ ...draft, tagIds: [...draft.tagIds].sort((a, b) => a - b) })
}

function readLocalDraft(key: string): LocalPostDraft | null {
  try {
    const draft = JSON.parse(localStorage.getItem(key) || 'null') as LocalPostDraft | null
    return draft && typeof draft.savedAt === 'number' ? draft : null
  } catch {
    return null
  }
}

function storeDraft(key: string, draft: PostDraftContent): boolean {
  try { localStorage.setItem(key, JSON.stringify({ ...draft, savedAt: Date.now() })); return true } catch { return false }
}

function removeDraft(key: string) {
  try { localStorage.removeItem(key) } catch { /* Server save success is independent of local storage. */ }
}

/** The article title, editable in place with the reading page's own type. */
function TitleField({ value, onChange, autoFocus = false }: { value: string; onChange: (value: string) => void; autoFocus?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null)

  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    // Where the browser sizes the field to its text, it matches the heading to
    // the subpixel; elsewhere, measure (whole pixels).
    if (CSS.supports('field-sizing', 'content')) return
    const fit = () => {
      element.style.height = 'auto'
      element.style.height = `${element.scrollHeight}px`
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [value])

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      onChange={(event) => onChange(event.target.value.replace(/\s*\n\s*/g, ' '))}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.preventDefault()
      }}
      autoFocus={autoFocus}
      placeholder="文章标题"
      aria-label="文章标题"
      autoComplete="off"
      className="article-title owner-title-field"
    />
  )
}

/** What a picker asks the editor to confirm deleting. */
interface TermToDelete {
  kind: 'tag' | 'category'
  id: number
  name: string
}

/** A picker row with a bin that asks the editor to confirm deleting the term. */
function TermRow({ label, onDelete, onPointerEnter, children }: { label: string; onDelete: () => void; onPointerEnter: () => void; children: ReactNode }) {
  return (
    // The whole row, bin included, takes the highlight under the pointer.
    <li className="owner-term-row" onPointerEnter={onPointerEnter}>
      {children}
      <button
        type="button"
        className="owner-term-delete"
        aria-label={label}
        title={label}
        tabIndex={-1}
        onClick={(event) => { event.stopPropagation(); onDelete() }}
      >
        <Trash2 />
      </button>
    </li>
  )
}

/** Clicks and keys inside a dialog opened from a picker must not close the picker. */
function insideDialog(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest('[role="alertdialog"], [role="dialog"]'))
}

/**
 * The tag row under the title, made of the reading page's own chips. Adding
 * opens a small floating picker, so nothing below the row moves.
 */
function TagPicker({
  tagIds,
  tags,
  onToggle,
  onCreate,
  onAskDelete,
  extra,
}: {
  tagIds: number[]
  tags: Tag[]
  onToggle: (id: number) => void
  onCreate: (name: string) => Promise<void>
  onAskDelete: (term: TermToDelete) => void
  /** Further quiet actions at the end of the row (the cover, when there is none). */
  extra?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [busy, setBusy] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const name = query.trim()
  const keyword = name.toLocaleLowerCase()
  const suggestions = tags
    .filter((tag) => !tagIds.includes(Number(tag.id)))
    .filter((tag) => !keyword || tag.name.toLocaleLowerCase().includes(keyword))
    .slice(0, 30)
  const exact = tags.some((tag) => tag.name.toLocaleLowerCase() === keyword)
  const options: Array<{ kind: 'tag'; tag: Tag } | { kind: 'create' }> = [
    ...suggestions.map((tag) => ({ kind: 'tag' as const, tag })),
    ...(name && !exact ? [{ kind: 'create' as const }] : []),
  ]

  useEffect(() => setActive(0), [query])

  useEffect(() => {
    if (!open) {
      return
    }
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node) && !insideDialog(event.target)) setOpen(false)
    }
    // Esc closes wherever focus is, unless a confirmation dialog takes it first.
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('[role="alertdialog"]')) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  const choose = async (option: (typeof options)[number] | undefined) => {
    if (!option || busy) return
    if (option.kind === 'tag') {
      onToggle(Number(option.tag.id))
      setQuery('')
      return
    }
    setBusy(true)
    try {
      await onCreate(name)
      setQuery('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div ref={rootRef} className="relative mt-5">
      <div className="article-tags flex flex-wrap items-center gap-2">
        {tagIds.map((tagId) => {
          const tag = tags.find((item) => Number(item.id) === tagId)
          return (
            <Badge key={tagId} variant="outline" className="owner-tag">
              {tag?.name ?? '…'}
              <button type="button" aria-label={`移除标签 ${tag?.name ?? tagId}`} onClick={() => onToggle(tagId)}>
                <X className="size-3" />
              </button>
            </Badge>
          )
        })}
        <button
          type="button"
          className="owner-add-pill"
          aria-expanded={open}
          aria-haspopup="listbox"
          onClick={() => setOpen((value) => !value)}
        >
          <Plus className="size-3" /> 标签
        </button>
        {extra}
      </div>
      {open && (
        <div className="owner-tag-popover">
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return
              if (event.key === 'ArrowDown') { event.preventDefault(); setActive((i) => Math.min(i + 1, options.length - 1)) }
              if (event.key === 'ArrowUp') { event.preventDefault(); setActive((i) => Math.max(i - 1, 0)) }
              if (event.key === 'Enter') { event.preventDefault(); void choose(options[active]) }
              if (event.key === 'Escape') { event.preventDefault(); setOpen(false) }
              if (event.key === 'Backspace' && !query && tagIds.length) onToggle(tagIds[tagIds.length - 1])
            }}
            placeholder="搜索或新建标签"
            aria-label="搜索或新建标签"
            autoComplete="off"
            autoFocus
          />
          {options.length > 0 ? (
            <ul role="listbox" aria-label="可选标签">
              {options.map((option, index) => {
                const button = (
                  <button
                    type="button"
                    role="option"
                    aria-selected={index === active}
                    data-active={index === active}
                    onPointerEnter={() => setActive(index)}
                    onClick={() => void choose(option)}
                  >
                    {option.kind === 'tag' ? <>{option.tag.name}</> : <><Plus /> 新建「{name}」</>}
                  </button>
                )
                if (option.kind !== 'tag') return <li key="__create">{button}</li>
                const tagId = Number(option.tag.id)
                return (
                  <TermRow key={option.tag.id} label={`删除标签 ${option.tag.name}`} onPointerEnter={() => setActive(index)} onDelete={() => onAskDelete({ kind: 'tag', id: tagId, name: option.tag.name })}>
                    {button}
                  </TermRow>
                )
              })}
            </ul>
          ) : (
            <p className="owner-empty">{tags.length ? '已经选完所有标签，输入名字可以新建。' : '输入名字，回车新建一个标签。'}</p>
          )}
        </div>
      )}
    </div>
  )
}

function draggingImage(dataTransfer: DataTransfer | null): boolean {
  return Array.from(dataTransfer?.items ?? []).some((item) => item.kind === 'file' && item.type.startsWith('image/'))
}

/**
 * Whether an image file is being dragged over the page. While it is, a
 * dropped image that misses every target is caught, so the browser does not
 * navigate away to the file and lose the edit.
 */
function usePageImageDrag(): boolean {
  const [active, setActive] = useState(false)
  useEffect(() => {
    let depth = 0
    const enter = (event: DragEvent) => {
      if (!draggingImage(event.dataTransfer)) return
      depth += 1
      setActive(true)
    }
    const leave = () => {
      depth = Math.max(0, depth - 1)
      if (depth === 0) setActive(false)
    }
    const over = (event: DragEvent) => {
      if (draggingImage(event.dataTransfer)) event.preventDefault()
    }
    const end = (event: DragEvent) => {
      if (event.type === 'drop' && draggingImage(event.dataTransfer)) event.preventDefault()
      depth = 0
      setActive(false)
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragleave', leave)
    window.addEventListener('dragover', over)
    window.addEventListener('drop', end)
    window.addEventListener('dragend', end)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('dragover', over)
      window.removeEventListener('drop', end)
      window.removeEventListener('dragend', end)
    }
  }, [])
  return active
}

/** Drop handlers that hand the first dropped image to `onImage`. */
function coverDropProps(onImage: (file: File) => void, setOver: (over: boolean) => void) {
  return {
    onDragOver: (event: React.DragEvent) => {
      if (!draggingImage(event.dataTransfer)) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
      setOver(true)
    },
    onDragLeave: (event: React.DragEvent) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false)
    },
    onDrop: (event: React.DragEvent) => {
      const file = Array.from(event.dataTransfer.files).find((item) => item.type.startsWith('image/'))
      setOver(false)
      if (!file) return
      event.preventDefault()
      onImage(file)
    },
  }
}

/** The kicker's category, chosen or created in place, like tags. */
function CategoryPicker({
  categoryId,
  categories,
  onChoose,
  onCreate,
  onAskDelete,
}: {
  categoryId: number | null
  categories: Category[]
  onChoose: (id: number | null) => void
  onCreate: (name: string) => Promise<void>
  onAskDelete: (term: TermToDelete) => void
}) {
  const [open, setOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [busy, setBusy] = useState(false)
  const rootRef = useRef<HTMLSpanElement>(null)
  const current = categories.find((category) => Number(category.id) === categoryId)
  const name = query.trim()
  const keyword = name.toLocaleLowerCase()
  const matches = categories.filter((category) => !keyword || category.name.toLocaleLowerCase().includes(keyword))
  const exact = categories.some((category) => category.name.toLocaleLowerCase() === keyword)
  const options: Array<{ kind: 'category'; category: Category } | { kind: 'none' } | { kind: 'create' }> = [
    ...matches.map((category) => ({ kind: 'category' as const, category })),
    ...(name && !exact ? [{ kind: 'create' as const }] : []),
    ...(!name && categoryId !== null ? [{ kind: 'none' as const }] : []),
  ]

  useEffect(() => setActive(0), [query])
  useEffect(() => {
    if (!open) {
      setQuery('')
      return
    }
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node) && !insideDialog(event.target)) setOpen(false)
    }
    // Esc closes wherever focus is, unless a confirmation dialog takes it first.
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('[role="alertdialog"]')) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  const choose = async (option: (typeof options)[number] | undefined) => {
    if (!option || busy) return
    if (option.kind === 'create') {
      setBusy(true)
      try {
        await onCreate(name)
      } finally {
        setBusy(false)
      }
    } else {
      onChoose(option.kind === 'category' ? Number(option.category.id) : null)
    }
    setOpen(false)
  }

  return (
    <span ref={rootRef} className="relative inline-flex">
      <button
        type="button"
        className="owner-inline-select"
        data-empty={!current}
        aria-label="分类"
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((value) => !value)}
      >
        {current?.name ?? '选择分类'}
        <ChevronDown aria-hidden="true" />
      </button>
      {open && (
        <div className="owner-tag-popover owner-category-popover">
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return
              if (event.key === 'ArrowDown') { event.preventDefault(); setActive((i) => Math.min(i + 1, options.length - 1)) }
              if (event.key === 'ArrowUp') { event.preventDefault(); setActive((i) => Math.max(i - 1, 0)) }
              if (event.key === 'Enter') { event.preventDefault(); void choose(options[active]) }
              if (event.key === 'Escape') { event.preventDefault(); setOpen(false) }
            }}
            placeholder="搜索或新建分类"
            aria-label="搜索或新建分类"
            autoComplete="off"
            autoFocus
          />
          <ul role="listbox" aria-label="可选分类">
            {options.map((option, index) => {
              const button = (
                <button
                  type="button"
                  role="option"
                  aria-selected={option.kind === 'category' && Number(option.category.id) === categoryId}
                  data-active={index === active}
                  data-muted={option.kind === 'none' || undefined}
                  onPointerEnter={() => setActive(index)}
                  onClick={() => void choose(option)}
                >
                  {option.kind === 'category' && (
                    <>
                      {option.category.name}
                      {Number(option.category.id) === categoryId && <Check className="owner-term-check" />}
                    </>
                  )}
                  {option.kind === 'create' && <>{busy ? <Loader2 className="animate-spin" /> : <Plus />} 新建「{name}」</>}
                  {option.kind === 'none' && <>不设分类</>}
                </button>
              )
              if (option.kind !== 'category') return <li key={`__${option.kind}`}>{button}</li>
              const id = Number(option.category.id)
              return (
                <TermRow key={option.category.id} label={`删除分类 ${option.category.name}`} onPointerEnter={() => setActive(index)} onDelete={() => onAskDelete({ kind: 'category', id, name: option.category.name })}>
                  {button}
                </TermRow>
              )
            })}
          </ul>
          {options.length === 0 && <p className="owner-empty">还没有分类，输入名字回车新建。</p>}
        </div>
      )}
    </span>
  )
}

interface ArticleEditingProps {
  /** Absent for a new article. */
  postId?: string
  /** The date shown in the kicker, as the reading view shows it. */
  date: string
  /** Leave editing without saving. */
  onClose: () => void
  /** A save that also leaves editing; carries the saved post when it could be read back. */
  onSaved: (post: AdminPost | null) => void
  /** Data fetched before editing opened, so the editor appears filled in at once. */
  initial?: EditingInitialData
}

export interface EditingInitialData {
  post?: AdminPost
  categories: Category[]
  tags: Tag[]
}

/** Everything the editor needs, fetched before the page switches into editing. */
export async function loadEditingData(postId?: string): Promise<EditingInitialData> {
  const [post, categories, tags] = await Promise.all([
    postId ? adminGetPost(postId) : Promise.resolve(undefined),
    listCategories(),
    listTags(),
  ])
  return { post, categories, tags }
}

/** The editable slots of the article column; the page around it stays as it is. */
export default function ArticleEditing(props: ArticleEditingProps) {
  return <ArticleEditingSession key={props.postId ?? 'new'} {...props} />
}

function ArticleEditingSession({ postId: id, date, onClose, onSaved, initial }: ArticleEditingProps) {
  const editing = Boolean(id)
  const navigate = useNavigate()
  const coverInputRef = useRef<HTMLInputElement>(null)
  const inlineUploadCountRef = useRef(0)
  const savingRef = useRef(false)

  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [status, setStatus] = useState<number>(POST_STATUS.Draft)
  const [categoryId, setCategoryId] = useState<number | null>(null)
  const [coverUrl, setCoverUrl] = useState<string | null>(null)
  const [tagIds, setTagIds] = useState<number[]>([])
  // The password is never part of the local draft backup; only a pending change is held here.
  const [locked, setLocked] = useState(false)
  const [password, setPassword] = useState('')
  const [removeLock, setRemoveLock] = useState(false)
  const [categories, setCategories] = useState<Category[]>(initial?.categories ?? [])
  const [tagsList, setTagsList] = useState<Tag[]>(initial?.tags ?? [])
  const [loading, setLoading] = useState(editing && !initial?.post)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState<'cover' | 'inline' | null>(null)
  const [hydrated, setHydrated] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [lastSavedSnapshot, setLastSavedSnapshot] = useState(() => draftSnapshot(EMPTY_DRAFT))
  const [localBackupSnapshot, setLocalBackupSnapshot] = useState('')

  const currentDraft = useMemo<PostDraftContent>(() => ({
    title,
    content,
    status,
    categoryId,
    coverUrl,
    tagIds,
  }), [categoryId, content, coverUrl, status, tagIds, title])
  const currentSnapshot = useMemo(() => draftSnapshot(currentDraft), [currentDraft])
  const passwordChange: string | null | undefined = removeLock ? null : password || undefined
  const dirty = hydrated && (currentSnapshot !== lastSavedSnapshot || passwordChange !== undefined)
  const latestDraft = useRef({ draft: currentDraft, dirty })
  latestDraft.current = { draft: currentDraft, dirty }

  useEffect(() => () => {
    if (latestDraft.current.dirty) storeDraft(draftKey(id), latestDraft.current.draft)
  }, [id])

  // The editor's own toolbar takes the bottom of small screens; the site Dock steps aside,
  // and the column drops its kept transform (owner.css). Set before paint, so the
  // toolbar never shows a frame in the wrong place.
  useLayoutEffect(() => {
    document.documentElement.setAttribute('data-owner-editing', '')
    return () => document.documentElement.removeAttribute('data-owner-editing')
  }, [])

  function applyDraft(draft: PostDraftContent) {
    setTitle(draft.title)
    setContent(draft.content)
    setStatus(draft.status)
    setCategoryId(draft.categoryId)
    setCoverUrl(draft.coverUrl)
    setTagIds(draft.tagIds)
  }

  function hydrate(post: AdminPost) {
    const serverDraft: PostDraftContent = {
      title: post.title || '',
      content: post.content || '',
      status: post.status,
      categoryId: post.category_id ?? null,
      coverUrl: post.cover_url ?? null,
      tagIds: (post.tags ?? []).map((tag) => Number(tag.id)),
    }
    setLocked(Boolean(post.locked))
    const localDraft = readLocalDraft(draftKey(id))
    const serverUpdatedAt = Date.parse(post.updated_at || post.created_at || '') || 0
    setLastSavedSnapshot(draftSnapshot(serverDraft))
    if (localDraft && localDraft.savedAt > serverUpdatedAt) {
      applyDraft(localDraft)
      setLocalBackupSnapshot(draftSnapshot(localDraft))
      toast.info('已恢复未保存的本地草稿')
    } else {
      applyDraft(serverDraft)
      removeDraft(draftKey(id))
      setLocalBackupSnapshot('')
    }
    setHydrated(true)
  }

  // Preloaded data fills the fields before the first paint: no empty flash.
  useLayoutEffect(() => {
    if (initial?.post) hydrate(initial.post)
    // Runs once for this session; `initial` is fixed when editing opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (initial) return
    Promise.all([listCategories(), listTags()])
      .then(([nextCategories, nextTags]) => {
        setCategories(nextCategories)
        setTagsList(nextTags)
      })
      .catch((loadError) => {
        toast.error('分类和标签加载失败', { description: (loadError as Error).message })
      })
  }, [initial])

  useEffect(() => {
    if (!id) {
      const localDraft = readLocalDraft(draftKey())
      setLastSavedSnapshot(draftSnapshot(EMPTY_DRAFT))
      if (localDraft) {
        applyDraft(localDraft)
        setLocalBackupSnapshot(draftSnapshot(localDraft))
        toast.info('已恢复未保存的本地草稿')
      }
      setHydrated(true)
      return
    }
    if (initial?.post) return
    adminGetPost(id)
      .then(hydrate)
      .catch((loadError) => {
        toast.error('文章加载失败', { description: (loadError as Error).message })
      })
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  useEffect(() => {
    if (!hydrated || !dirty) return
    const timer = window.setTimeout(() => {
      if (storeDraft(draftKey(id), currentDraft)) setLocalBackupSnapshot(currentSnapshot)
    }, 700)
    return () => window.clearTimeout(timer)
  }, [currentDraft, currentSnapshot, dirty, hydrated, id])

  useEffect(() => {
    if (!dirty) return
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      storeDraft(draftKey(id), latestDraft.current.draft)
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warnBeforeUnload)
    return () => window.removeEventListener('beforeunload', warnBeforeUnload)
  }, [dirty, id])

  const pageImageDrag = usePageImageDrag()
  const [coverOver, setCoverOver] = useState(false)
  const coverDrop = coverDropProps((file) => void pickCover(file), setCoverOver)

  async function pickCover(file: File) {
    setUploading('cover')
    try {
      setCoverUrl(await uploadImageDirect(file))
    } catch (uploadError) {
      toast.error('封面上传失败', { description: (uploadError as Error).message })
    } finally {
      setUploading(null)
    }
  }

  async function uploadInlineImage(file: File): Promise<string> {
    inlineUploadCountRef.current += 1
    setUploading('inline')
    try {
      return await uploadImageDirect(file)
    } finally {
      inlineUploadCountRef.current -= 1
      if (inlineUploadCountRef.current === 0) {
        setUploading((current) => current === 'inline' ? null : current)
      }
    }
  }

  // Usage counts for the delete confirmation, from one list of every post.
  const postsForUsage = useRef<Promise<AdminPost[]> | null>(null)
  const usagePosts = () => (postsForUsage.current ??= adminListPosts().catch((usageError) => {
    postsForUsage.current = null
    throw usageError
  }))
  const countCategoryUsage = useCallback(async (categoryToCount: number) => (
    (await usagePosts()).filter((post) => post.category_id === categoryToCount).length
  ), [])
  const countTagUsage = useCallback(async (tagToCount: number) => (
    (await usagePosts()).filter((post) => post.tags?.some((tag) => tag.id === tagToCount)).length
  ), [])

  // Deleting a tag or category: one confirmation dialog, saying what it affects.
  const [termToDelete, setTermToDelete] = useState<TermToDelete | null>(null)
  const [termUsage, setTermUsage] = useState<number | null>(null)

  function askDeleteTerm(term: TermToDelete) {
    setTermToDelete(term)
    setTermUsage(null)
    const count = term.kind === 'tag' ? countTagUsage(term.id) : countCategoryUsage(term.id)
    count.then(setTermUsage).catch(() => setTermUsage(-1))
  }

  async function deleteTerm() {
    if (!termToDelete) return
    const { kind, id: termId } = termToDelete
    if (kind === 'category') {
      await deleteCategory(String(termId))
      setCategories((current) => current.filter((category) => Number(category.id) !== termId))
      setCategoryId((current) => current === termId ? null : current)
    } else {
      await deleteTag(String(termId))
      setTagsList((current) => current.filter((tag) => Number(tag.id) !== termId))
      setTagIds((current) => current.filter((value) => value !== termId))
    }
    postsForUsage.current = null
  }

  const termLabel = termToDelete?.kind === 'category' ? '分类' : '标签'
  const termUsageText = termUsage === null
    ? '正在统计使用它的文章…'
    : termUsage > 0
      ? `${termUsage} 篇文章在用，${termToDelete?.kind === 'category' ? '这些文章会变为未分类' : '会从这些文章上移除'}。`
      : termUsage === 0 ? '没有文章在用。' : '无法统计使用情况。'

  async function addTag(name: string) {
    const existing = tagsList.find((tag) => tag.name.toLocaleLowerCase() === name.toLocaleLowerCase())
    try {
      if (existing) {
        setTagIds((current) => Array.from(new Set([...current, Number(existing.id)])))
      } else {
        const created = await createTag(name)
        setTagsList((current) => [...current, { id: String(created.id), name: created.name, count: 0 }])
        setTagIds((current) => [...current, created.id])
      }
    } catch (tagError) {
      toast.error('添加标签失败', { description: (tagError as Error).message })
    }
  }

  function toggleTag(tagId: number) {
    setTagIds((current) => (
      current.includes(tagId) ? current.filter((value) => value !== tagId) : [...current, tagId]
    ))
  }

  async function addCategory(name: string) {
    try {
      await createCategory(name)
      const next = await listCategories()
      setCategories(next)
      const created = next.find((category) => category.name === name)
      if (created) setCategoryId(Number(created.id))
    } catch (categoryError) {
      toast.error('新建分类失败', { description: (categoryError as Error).message })
    }
  }

  const [leaveOpen, setLeaveOpen] = useState(false)

  function leave() {
    if (dirty) {
      setLeaveOpen(true)
      return
    }
    leaveNow()
  }

  function leaveNow() {
    setLeaveOpen(false)
    if (dirty) storeDraft(draftKey(id), latestDraft.current.draft)
    onClose()
  }

  /** `exit` leaves the editor for the reading view after a successful save. */
  async function save(statusOverride?: number, exit = false) {
    if (!hydrated || savingRef.current) return
    if (uploading) { toast.info('请等待图片上传完成'); return }
    if (!title.trim()) {
      toast.error('标题不能为空')
      return
    }
    savingRef.current = true
    setSaving(true)
    try {
      const nextStatus = statusOverride ?? status
      const payload = {
        title: title.trim(),
        content,
        status: nextStatus,
        category_id: categoryId,
        cover_url: coverUrl,
        tag_ids: tagIds,
        ...(passwordChange !== undefined ? { password: passwordChange } : {}),
      }
      let postId = Number(id)
      if (editing) {
        await updatePost(postId, payload)
      } else {
        postId = (await createPost(payload)).id
      }
      const latest = latestDraft.current.draft
      const afterSave = { ...latest,
        title: latest.title === currentDraft.title ? payload.title : latest.title,
        status: latest.status === currentDraft.status ? nextStatus : latest.status,
      }
      setTitle(afterSave.title)
      setStatus(afterSave.status)
      if (passwordChange !== undefined) {
        setLocked(passwordChange !== null)
        // Keep anything typed while the request was in flight as the next pending change.
        setPassword((current) => (current === passwordChange ? '' : current))
        setRemoveLock(false)
      }
      const savedSnapshot = draftSnapshot({ ...currentDraft, title: payload.title, status: nextStatus })
      const stillDirty = draftSnapshot(afterSave) !== savedSnapshot
      setLastSavedSnapshot(savedSnapshot)
      setLocalBackupSnapshot('')
      removeDraft(draftKey(id))
      if (stillDirty && storeDraft(draftKey(String(postId)), afterSave)) {
        setLocalBackupSnapshot(draftSnapshot(afterSave))
      }
      // New-post drafts have moved to the assigned ID before navigation.
      latestDraft.current = { draft: afterSave, dirty: editing && stillDirty }
      toast.success(nextStatus === POST_STATUS.Published ? '文章已发布' : '已保存')
      if (!editing) {
        navigate(exit ? `/article/${postId}` : `/article/${postId}?edit`, { replace: true })
      } else if (exit) {
        // Read the post back so the reading view shows it at once, without reloading the page.
        onSaved(await adminGetPost(postId).catch(() => null))
      }
    } catch (saveError) {
      toast.error('保存失败', { description: (saveError as Error).message })
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  async function remove() {
    if (!id) return
    await deletePost(Number(id))
    removeDraft(draftKey(id))
    latestDraft.current = { draft: currentDraft, dirty: false }
    toast.success('文章已删除')
    navigate('/articles', { replace: true })
  }

  if (loading) {
    return <div className="flex items-center gap-2 py-16 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> 正在打开编辑…</div>
  }

  const saveState = saving
    ? '保存中…'
    : uploading
      ? '上传中…'
      : dirty
        ? localBackupSnapshot === currentSnapshot ? '已暂存在本机' : '未保存'
        : editing ? '已保存' : '新文章'
  const saveTone = saving || uploading ? 'busy' : dirty ? 'dirty' : 'clean'
  const published = status === POST_STATUS.Published
  const busy = saving || Boolean(uploading)
  const words = content.replace(/\s+/g, '').length

  return (
    <div
      className="owner-article-editing"
      onKeyDown={(event) => {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
          event.preventDefault()
          void save()
        }
      }}
    >
      <input
        ref={coverInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) void pickCover(file)
          event.target.value = ''
        }}
      />
      {/* Save state and length: a quiet corner badge, out of the article's header. */}
      <span className="owner-save-state" data-state={saveTone} aria-live="polite">
        {saveState}
        <span className="owner-count">{words.toLocaleString()} 字</span>
      </span>
      <ArticleColumn
        actions={
          <>
            <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full" onClick={() => setSettingsOpen(true)} aria-label="文章设置" title="状态、访问密码与删除">
              <Settings2 />
            </Button>
            <Button variant="ghost" size="sm" className="h-8 rounded-full px-3" onClick={leave}>
              退出编辑
            </Button>
            {!published && (
              <Button variant="outline" size="sm" className="h-8 rounded-full px-3" disabled={busy} onClick={() => void save()}>
                保存草稿
              </Button>
            )}
            <Button size="sm" className="h-8 rounded-full px-4" disabled={busy} onClick={() => void save(published ? undefined : POST_STATUS.Published, true)} title="⌘S 保存并继续编辑">
              {saving && <Loader2 className="animate-spin" />}
              {published ? '保存' : '发布'}
            </Button>
          </>
        }
        category={
          <CategoryPicker
            categoryId={categoryId}
            categories={categories}
            onChoose={setCategoryId}
            onCreate={addCategory}
            onAskDelete={askDeleteTerm}
          />
        }
        date={date}
        meta={
          <>
            {!published && <span className="owner-status-mark">{STATUS_LABEL[status]}</span>}
            {(locked && !removeLock) || passwordChange ? (
              <span className="inline-flex items-center gap-1"><Lock className="size-3.5" /> 已加密</span>
            ) : null}
          </>
        }
        title={<TitleField value={title} onChange={setTitle} autoFocus={!editing} />}
        tags={
          <TagPicker
            tagIds={tagIds}
            tags={tagsList}
            onToggle={toggleTag}
            onCreate={addTag}
            onAskDelete={askDeleteTerm}
            extra={!coverUrl && (
              <button type="button" className="owner-add-pill" onClick={() => coverInputRef.current?.click()} disabled={busy}>
                {uploading === 'cover' ? <Loader2 className="size-3 animate-spin" /> : <ImagePlus className="size-3" />}
                {uploading === 'cover' ? '上传中' : '封面'}
              </button>
            )}
          />
        }
        cover={coverUrl ? (
          <div className="article-cover owner-cover relative mt-9 overflow-hidden rounded-xl" data-drop-over={coverOver || undefined} {...coverDrop}>
            <img src={imageUrl(coverUrl)} alt="文章封面" className="block max-h-[30rem] w-full object-cover" />
            {uploading === 'cover' && (
              <div className="owner-cover-loading"><Loader2 className="size-5 animate-spin" /></div>
            )}
            {pageImageDrag && uploading !== 'cover' && (
              <div className="owner-cover-drop-hint" aria-hidden="true">松开，替换封面</div>
            )}
            <div className="owner-cover-actions">
              <Button variant="outline" size="sm" className="h-8 rounded-full" disabled={busy} onClick={() => coverInputRef.current?.click()}>
                <ImagePlus /> 更换
              </Button>
              <Button variant="outline" size="sm" className="h-8 rounded-full" disabled={busy} onClick={() => setCoverUrl(null)}>
                <X /> 移除
              </Button>
            </div>
          </div>
        ) : (pageImageDrag || uploading === 'cover') ? (
          // Shown only while an image is dragged over the page, where the cover will sit.
          <button
            type="button"
            className="owner-cover-dropzone mt-9"
            data-drop-over={coverOver || undefined}
            onClick={() => coverInputRef.current?.click()}
            {...coverDrop}
          >
            {uploading === 'cover'
              ? <><Loader2 className="animate-spin" /> 正在上传封面</>
              : <><ImagePlus /> 拖到这里，设为封面</>}
          </button>
        ) : null}
        body={
          <MarkdownEditor
            key={id ?? 'new'}
            value={content}
            onChange={setContent}
            onUploadImage={uploadInlineImage}
            uploadingImage={Boolean(uploading)}
          />
        }
      />

      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>文章设置</DialogTitle>
            <DialogDescription>修改会在保存文章时生效。</DialogDescription>
          </DialogHeader>
          <div className="grid gap-6 py-1">
            <div className="grid gap-2.5">
              <Label>可见范围</Label>
              <div className="owner-segment w-fit" role="group" aria-label="可见范围">
                {[POST_STATUS.Published, POST_STATUS.Draft, POST_STATUS.Private].map((value) => (
                  <button key={value} type="button" aria-pressed={status === value} onClick={() => setStatus(value)}>
                    {STATUS_LABEL[value]}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">草稿和私密文章只有登录后才能看到。</p>
            </div>

            <div className="grid gap-2.5">
              <Label htmlFor="post-password">访问密码</Label>
              {locked && (
                <div className="flex items-center justify-between gap-2 rounded-lg bg-secondary/60 px-3 py-2 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="size-3.5" aria-hidden="true" />
                    {removeLock ? '保存后取消加密' : '已加密'}
                  </span>
                  <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setRemoveLock(!removeLock)}>
                    {removeLock ? '保留加密' : '取消加密'}
                  </Button>
                </div>
              )}
              {!removeLock && (
                <div className="flex gap-2">
                  <Input
                    id="post-password"
                    type="text"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder={locked ? '输入新密码以修改' : '留空则公开'}
                    maxLength={128}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <Button
                    variant="outline"
                    className="shrink-0"
                    onClick={() => {
                      const value = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000
                      setPassword(String(value).padStart(6, '0'))
                    }}
                  >
                    随机 6 位
                  </Button>
                </div>
              )}
              <p className="text-xs leading-relaxed text-muted-foreground">
                {locked
                  ? '保存后无法再查看密码，记得先复制；忘记时在这里设置一个新的。'
                  : '设置后，文章仍出现在列表里，但读者输入密码才能看到正文。'}
              </p>
            </div>
          </div>
          <DialogFooter className="gap-2 sm:justify-between">
            {editing ? (
              <Button variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => { setSettingsOpen(false); setDeleteOpen(true) }}>
                <Trash2 /> 删除文章
              </Button>
            ) : <span />}
            <Button onClick={() => setSettingsOpen(false)}>完成</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDelete
        open={termToDelete !== null}
        onOpenChange={(open) => { if (!open) setTermToDelete(null) }}
        title={`删除${termLabel}「${termToDelete?.name ?? ''}」？`}
        description={termUsageText}
        onConfirm={deleteTerm}
      />

      <AlertDialog open={leaveOpen} onOpenChange={setLeaveOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>退出编辑？</AlertDialogTitle>
            <AlertDialogDescription>还有没保存的修改。它们会留在这台设备的草稿里，下次打开编辑时可以接着写。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>继续编辑</AlertDialogCancel>
            <AlertDialogAction onClick={leaveNow}>退出编辑</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ConfirmDelete
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`删除「${title || '这篇文章'}」？`}
        description="文章会被永久删除，无法恢复。正文里引用的图片仍保留在存储中。"
        onConfirm={remove}
      />
    </div>
  )
}
