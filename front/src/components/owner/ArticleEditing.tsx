import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ImagePlus, Loader2, Lock, X } from 'lucide-react'
import { toast } from 'sonner'
import { MarkdownEditor } from './MarkdownEditor'
import { ConfirmDelete } from './ConfirmDelete'
import { SettingsMenu } from './ArticleSettingsMenu'
import { CategoryPicker, TagPicker, type TermToDelete } from './TermPickers'
import { coverDropProps, usePageImageDrag } from './coverDrop'
import { draftKey, draftSnapshot, EMPTY_DRAFT, readLocalDraft, removeDraft, storeDraft, type PostDraftContent } from './postDraft'
import { ArticleColumn } from '@/components/article/ArticleColumn'
import { Button } from '@/components/ui/button'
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

// Drafts and private posts behave the same (only the signed-in owner sees
// them), so the editor offers one choice: public, or only me.
const STATUS_LABEL: Record<number, string> = {
  [POST_STATUS.Published]: '公开',
  [POST_STATUS.Draft]: '仅自己可见',
  [POST_STATUS.Private]: '仅自己可见',
  [POST_STATUS.Deleted]: '已隐藏',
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

  // A term no article uses goes at once; one in use asks first, saying how many.
  function askDeleteTerm(term: TermToDelete) {
    const count = term.kind === 'tag' ? countTagUsage(term.id) : countCategoryUsage(term.id)
    count.catch(() => -1).then((used) => {
      if (used !== 0) {
        setTermUsage(used)
        setTermToDelete(term)
        return
      }
      void removeTerm(term)
        .then(() => toast(`已删除${term.kind === 'tag' ? '标签' : '分类'}「${term.name}」`))
        .catch((error: Error) => toast.error('删除失败', { description: error.message }))
    })
  }

  async function deleteTerm() {
    if (termToDelete) await removeTerm(termToDelete)
  }

  async function removeTerm({ kind, id: termId }: TermToDelete) {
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
  // Asked only for a term in use, or when its use could not be counted.
  const termUsageText = termUsage !== null && termUsage > 0
    ? `${termUsage} 篇文章在用，${termToDelete?.kind === 'category' ? '这些文章会变为未分类' : '会从这些文章上移除'}。`
    : '无法统计使用情况。'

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

  // Leaving never asks: unsaved changes stay on this device and come back the
  // next time the article is edited.
  function leave() {
    if (dirty) {
      storeDraft(draftKey(id), latestDraft.current.draft)
      toast('修改还没保存，已暂存在本机', { description: '下次编辑时会自动恢复。' })
    }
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
            <SettingsMenu
              open={settingsOpen}
              onOpenChange={setSettingsOpen}
              isPublic={published}
              // "Only me" keeps a post that was already private as it was.
              onPublicChange={(value) => setStatus(value ? POST_STATUS.Published : status === POST_STATUS.Private ? status : POST_STATUS.Draft)}
              locked={locked}
              removeLock={removeLock}
              onRemoveLockChange={setRemoveLock}
              password={password}
              onPasswordChange={setPassword}
              onDelete={editing ? () => { setSettingsOpen(false); setDeleteOpen(true) } : undefined}
            />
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

      <ConfirmDelete
        open={termToDelete !== null}
        onOpenChange={(open) => { if (!open) setTermToDelete(null) }}
        title={`删除${termLabel}「${termToDelete?.name ?? ''}」？`}
        description={termUsageText}
        onConfirm={deleteTerm}
      />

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
