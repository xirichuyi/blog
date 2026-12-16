import { useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, ChevronDown, FileUp, Loader2, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDelete } from './ConfirmDelete'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { createBook, deleteBook, deleteBookFile, updateBook, type BookPayload } from '@/services/admin'
import { imageUrl, type Book, type ReadingStatus } from '@/services/api'
import { uploadBookFileDirect, uploadImageDirect } from '@/services/upload'
import './owner.css'

const EMPTY_BOOK: BookPayload = {
  title: '',
  author: '',
  description: '',
  cover_url: null,
  reading_status: 'want_to_read',
  progress: 0,
  rating: null,
  notes: '',
  started_at: null,
  finished_at: null,
  is_public: true,
}

const STATUS: Record<ReadingStatus, string> = {
  reading: '在读',
  finished: '读过',
  want_to_read: '想读',
  paused: '暂歇',
}

function payloadFromBook(book: Book): BookPayload {
  return {
    title: book.title,
    author: book.author,
    description: book.description,
    cover_url: book.cover_url,
    reading_status: book.reading_status,
    progress: book.progress,
    rating: book.rating,
    notes: book.notes,
    started_at: book.started_at,
    finished_at: book.finished_at,
    is_public: book.is_public,
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function formatBytes(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

interface EpubMetadata {
  author: string
  cover: File | null
  description: string
  title: string
}

function imageExtension(contentType: string): string {
  if (contentType === 'image/png') return 'png'
  if (contentType === 'image/webp') return 'webp'
  if (contentType === 'image/gif') return 'gif'
  return 'jpg'
}

function plainText(value: string): string {
  return new DOMParser().parseFromString(value, 'text/html').body.textContent?.trim() ?? ''
}

async function readEpubMetadata(file: File): Promise<EpubMetadata> {
  const { default: createEpub } = await import('epubjs')
  const epub = createEpub(await file.arrayBuffer())
  try {
    const [metadata, coverUrl] = await Promise.all([epub.loaded.metadata, epub.coverUrl()])
    let cover: File | null = null
    if (coverUrl) {
      const blob = await fetch(coverUrl).then((response) => response.blob())
      if (blob.type.startsWith('image/')) {
        const name = `${file.name.replace(/\.epub$/i, '')}-cover.${imageExtension(blob.type)}`
        cover = new File([blob], name, { type: blob.type })
      }
    }
    return {
      author: metadata.creator?.trim() ?? '',
      cover,
      description: plainText(metadata.description ?? ''),
      title: metadata.title?.trim() ?? '',
    }
  } finally {
    epub.destroy()
  }
}

type PendingDelete = { kind: 'book' } | { kind: 'file'; fileId: number; fileName: string }

/** Add or edit one book on the shelf, its EPUB files included. */
export default function BookEditDialog({
  book,
  onClose,
  onChanged,
}: {
  /** The book being edited, 'new' to add one, null when closed. */
  book: Book | 'new' | null
  onClose: () => void
  onChanged: () => Promise<void> | void
}) {
  const [form, setForm] = useState<BookPayload>(EMPTY_BOOK)
  const [busy, setBusy] = useState(false)
  const [readingEpub, setReadingEpub] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [selectedEpub, setSelectedEpub] = useState<File | null>(null)
  const [embeddedCover, setEmbeddedCover] = useState<File | null>(null)
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null)
  const epubInputRef = useRef<HTMLInputElement>(null)
  const coverInputRef = useRef<HTMLInputElement>(null)
  const isNew = book === 'new'
  const existing = book && book !== 'new' ? book : null

  const embeddedCoverUrl = useMemo(
    () => embeddedCover ? URL.createObjectURL(embeddedCover) : null,
    [embeddedCover],
  )
  useEffect(() => () => {
    if (embeddedCoverUrl) URL.revokeObjectURL(embeddedCoverUrl)
  }, [embeddedCoverUrl])

  useEffect(() => {
    if (!book) return
    setForm(book === 'new' ? { ...EMPTY_BOOK } : payloadFromBook(book))
    setSelectedEpub(null)
    setEmbeddedCover(null)
    setUploadProgress(0)
  }, [book])

  const close = () => {
    if (!busy) onClose()
  }

  const chooseEpub = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.epub')) {
      toast.error('只能上传 EPUB 文件')
      return
    }
    setSelectedEpub(file)
    setReadingEpub(true)
    try {
      const metadata = await readEpubMetadata(file)
      setEmbeddedCover((current) => current ?? metadata.cover)
      setForm((current) => ({
        ...current,
        author: current.author.trim() || metadata.author,
        description: current.description.trim() || metadata.description,
        title: current.title.trim() || metadata.title || file.name.replace(/\.epub$/i, ''),
      }))
    } catch (error) {
      setForm((current) => current.title.trim()
        ? current
        : { ...current, title: file.name.replace(/\.epub$/i, '') })
      toast.warning('已选择 EPUB，但无法读取书籍信息', { description: (error as Error).message })
    } finally {
      setReadingEpub(false)
    }
  }

  const save = async () => {
    if (!form.title.trim()) return
    if (isNew && !selectedEpub) {
      toast.error('请先选择 EPUB 文件')
      return
    }
    setBusy(true)
    let createdBookId: number | null = null
    try {
      const coverUrl = embeddedCover ? await uploadImageDirect(embeddedCover) : form.cover_url
      const payload = { ...form, cover_url: coverUrl }
      const savedBook = isNew ? await createBook(payload) : await updateBook(existing!.id, payload)
      if (isNew) createdBookId = savedBook.id

      if (selectedEpub) {
        setUploadProgress(0)
        await uploadBookFileDirect(
          savedBook.id,
          selectedEpub,
          (progress) => setUploadProgress(progress.percent),
          new AbortController().signal,
        )
      }
      toast.success(isNew ? '书籍已添加' : '书籍已更新')
      await onChanged()
      onClose()
    } catch (error) {
      if (createdBookId !== null) await deleteBook(createdBookId).catch(() => undefined)
      toast.error('书籍保存失败', { description: (error as Error).message })
    } finally {
      setBusy(false)
      setUploadProgress(0)
    }
  }

  const confirmDelete = async () => {
    if (!pendingDelete || !existing) return
    if (pendingDelete.kind === 'book') {
      await deleteBook(existing.id)
      toast.success('书籍已删除')
      await onChanged()
      onClose()
    } else {
      await deleteBookFile(pendingDelete.fileId)
      toast.success('文件已删除')
      await onChanged()
    }
  }

  const coverSrc = embeddedCoverUrl || imageUrl(form.cover_url ?? undefined)

  return (
    <>
      <Dialog open={book !== null} onOpenChange={(open) => !open && close()}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{isNew ? '添加书籍' : '编辑书籍'}</DialogTitle>
            <DialogDescription>选择 EPUB 后会自动读取标题、作者和封面。</DialogDescription>
          </DialogHeader>
          <div className="space-y-5">
            <div className="flex items-center gap-4">
              <button
                type="button"
                className="grid h-28 w-20 shrink-0 place-items-center overflow-hidden rounded-md bg-secondary text-muted-foreground"
                onClick={() => coverInputRef.current?.click()}
                aria-label="更换封面"
                title="更换封面"
              >
                {coverSrc ? <img src={coverSrc} alt="" className="h-full w-full object-cover" /> : <BookOpen />}
              </button>
              <div className="text-xs leading-5 text-muted-foreground">
                <p className="text-sm font-medium text-foreground">书籍封面</p>
                <p className="mt-1">点击封面可另选图片；未选择时使用 EPUB 内嵌封面。</p>
              </div>
              <input ref={coverInputRef} type="file" accept="image/*" className="hidden" onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) setEmbeddedCover(file)
                event.target.value = ''
              }} />
            </div>

            <div className="space-y-2">
              <Label>{isNew ? <>EPUB 文件 <span className="text-destructive">*</span></> : '追加 EPUB 文件'}</Label>
              <input ref={epubInputRef} type="file" accept=".epub,application/epub+zip" className="hidden" onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) void chooseEpub(file)
                event.target.value = ''
              }} />
              <div className="flex min-h-11 items-center gap-3 rounded-md bg-secondary/60 px-3 py-2">
                {readingEpub ? <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" /> : <FileUp className="size-4 shrink-0 text-muted-foreground" />}
                <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
                  {readingEpub ? '正在读取书籍信息…' : selectedEpub ? `${selectedEpub.name} · ${formatBytes(selectedEpub.size)}` : '未选择 EPUB'}
                </span>
                {selectedEpub && <Button variant="ghost" size="icon" className="size-7" onClick={() => setSelectedEpub(null)} aria-label="移除 EPUB"><X /></Button>}
                <Button type="button" variant="outline" size="sm" onClick={() => epubInputRef.current?.click()}>{selectedEpub ? '更换' : '选择 EPUB'}</Button>
              </div>
              {existing && existing.files.length > 0 && (
                <ul className="space-y-1.5">
                  {existing.files.map((file) => (
                    <li key={file.id} className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs">
                      <span className="font-medium">{file.format.toUpperCase()}</span>
                      <span className="min-w-0 flex-1 truncate text-muted-foreground">{file.file_name} · {formatBytes(file.file_size)}</span>
                      <Button variant="ghost" size="icon" className="size-7" aria-label={`删除 ${file.file_name}`}
                        onClick={() => setPendingDelete({ kind: 'file', fileId: file.id, fileName: file.file_name })}>
                        <X />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="书名"><Input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></Field>
              <Field label="作者"><Input value={form.author} onChange={(event) => setForm({ ...form, author: event.target.value })} /></Field>
              <Field label="阅读状态">
                <Select value={form.reading_status} onValueChange={(value) => setForm({ ...form, reading_status: value as ReadingStatus })}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(STATUS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="进度（0–100）"><Input type="number" min={0} max={100} value={form.progress} onChange={(event) => setForm({ ...form, progress: clamp(Number(event.target.value) || 0, 0, 100) })} /></Field>
            </div>
            <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 accent-primary" checked={form.is_public} onChange={(event) => setForm({ ...form, is_public: event.target.checked })} />
              显示在公开书架
            </label>
            <details className="group rounded-lg border">
              <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
                更多信息
                <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" />
              </summary>
              <div className="space-y-4 border-t p-4">
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="评分（1–5）"><Input type="number" min={1} max={5} value={form.rating ?? ''} onChange={(event) => setForm({ ...form, rating: event.target.value ? clamp(Number(event.target.value) || 1, 1, 5) : null })} /></Field>
                  <Field label="开始日期"><Input type="date" value={form.started_at ?? ''} onChange={(event) => setForm({ ...form, started_at: event.target.value || null })} /></Field>
                  <Field label="完成日期"><Input type="date" value={form.finished_at ?? ''} onChange={(event) => setForm({ ...form, finished_at: event.target.value || null })} /></Field>
                </div>
                <Field label="简介"><Textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></Field>
                <Field label="书评 / 笔记（Markdown）"><Textarea className="min-h-40 font-mono" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></Field>
              </div>
            </details>
          </div>
          <DialogFooter className="gap-2 sm:justify-between">
            {existing ? (
              <Button variant="ghost" className="text-destructive hover:text-destructive" disabled={busy} onClick={() => setPendingDelete({ kind: 'book' })}>
                <Trash2 /> 删除书籍
              </Button>
            ) : <span />}
            <div className="flex gap-2">
              <Button variant="outline" disabled={busy} onClick={close}>取消</Button>
              <Button disabled={busy || readingEpub || !form.title.trim() || (isNew && !selectedEpub)} onClick={() => void save()}>
                {busy && <Loader2 className="animate-spin" />}
                {busy && selectedEpub ? `上传中 ${uploadProgress}%` : isNew ? '添加书籍' : '保存'}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDelete
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title={pendingDelete?.kind === 'file' ? '删除这个文件？' : `删除「${existing?.title ?? ''}」？`}
        description={pendingDelete?.kind === 'file'
          ? `「${pendingDelete.fileName}」会从书架中移除，无法恢复。`
          : '书籍信息和它的全部电子书文件都会被删除，无法恢复。'}
        onConfirm={confirmDelete}
      />
    </>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-2"><Label>{label}</Label>{children}</div>
}
