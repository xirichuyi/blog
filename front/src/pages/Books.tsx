import { HoverSurface } from '@/components/HoverSurface'
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { LibraryBig, Pencil, Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { SEO } from '@/components/SEO'
import {
  imageUrl,
  listBooks,
  type Book,
  type BookFile,
  type ReadingStatus,
} from '@/services/api'
import './Books.css'
import { BookCoverImage } from '@/components/books/BookCoverImage'
import { Button } from '@/components/ui/button'
import { adminListBooks, getAdminSession } from '@/services/admin'
import { useAdminAuth } from '@/providers/admin-auth'
import { loadBookshelfProgress } from '@/lib/books/bookshelf-progress'
import type { ReaderProgress } from '@/lib/books/book-progress'

type ShelfProgress = Record<number, ReaderProgress | null>

const BookEditDialog = lazy(() => import('@/components/owner/BookEditDialog'))

const STATUS: Record<ReadingStatus, string> = {
  reading: '在读',
  finished: '读过',
  want_to_read: '想读',
  paused: '暂歇',
}

function readableFile(book: Book): BookFile | undefined {
  return book.files.find((file) => ['epub', 'pdf'].includes(file.format.toLowerCase()))
}

function BookCover({ book, lazy }: { book: Book; lazy: boolean }) {
  const cover = imageUrl(book.cover_url ?? undefined)
  return (
    <span className="library-book-cover">
      <BookCoverImage src={cover} title={book.title} lazy={lazy} />
      <span className="library-book-pages" aria-hidden="true" />
    </span>
  )
}

function BookCard({ book, lazy, progress, onEdit }: { book: Book; lazy: boolean; progress: ShelfProgress; onEdit?: () => void }) {
  const file = book.files.find(file => progress[file.id]) ?? readableFile(book)
  const position = file ? progress[file.id] : null
  const percent = position ? position.kind === 'epub' ? position.percent : position.page / position.pages * 100 : null
  const progressLabel = position ? position.kind === 'epub' ? `上次读到 ${Math.round(position.percent)}%` : `上次读到第 ${position.page} / ${position.pages} 页` : ''
  const content = (
    <>
      <BookCover book={book} lazy={lazy} />
      <span className="library-book-copy">
        <span className="library-book-status">{STATUS[book.reading_status]}{!book.is_public && ' · 隐藏'}</span>
        <strong>{book.title}</strong>
        <small>{book.author || '佚名'}</small>
        {percent !== null && (
          <span className="library-book-progress" aria-label={progressLabel}>
            <i style={{ width: `${percent}%` }} />
          </span>
        )}
        <span className="library-book-action">{onEdit ? '编辑这本书 →' : file ? `${position ? '继续阅读' : '开始阅读'} ${file.format.toUpperCase()} →` : '仅有阅读笔记'}</span>
        {position && <small>{progressLabel}</small>}
      </span>
    </>
  )

  // The owner's edit mode: the whole card opens the book's editor instead of the reader.
  if (onEdit) {
    return (
      <button type="button" className="library-book hover-list-item text-left" onClick={onEdit} aria-label={`编辑 ${book.title}`}>
        {content}
      </button>
    )
  }

  return file ? (
    <Link className="library-book hover-list-item" to={`/books/${book.id}/read?file=${file.id}`} aria-label={`Read ${book.title}`}>
      {content}
    </Link>
  ) : (
    <article className="library-book is-unavailable">{content}</article>
  )
}

function EmptyBookshelf() {
  return (
    <div className="library-empty">
      <LibraryBig />
      <h2>书架还是空的</h2>
      <p>书会在适合的时间来到这里。</p>
    </div>
  )
}

export default function Books() {
  const [books, setBooks] = useState<Book[] | null>(null)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState<ShelfProgress>({})
  const { loading: authLoading, session } = useAdminAuth()
  const owner = Boolean(session)
  const [editMode, setEditMode] = useState(false)
  const [editing, setEditing] = useState<Book | 'new' | null>(null)

  // The owner also sees books hidden from the public shelf.
  const load = useCallback(async () => {
    if (authLoading) return
    setError('')
    try {
      const next = owner ? await adminListBooks() : await listBooks()
      setBooks(next)
      setEditing((current) => current && current !== 'new' ? next.find((book) => book.id === current.id) ?? null : current)
    } catch (loadError) {
      setError((loadError as Error).message)
    }
  }, [authLoading, owner])
  useEffect(() => { void load() }, [load])

  useEffect(() => {
    if (!books) return
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 8000)
    setProgress({})
    void getAdminSession(controller.signal).then(async account => {
      await Promise.all(books.flatMap(book => book.files
        .filter(file => ['epub', 'pdf'].includes(file.format.toLowerCase()))
        .map(async file => {
          const position = await loadBookshelfProgress(book.id, file.id, file.format, account?.email ?? null, controller.signal)
          if (!controller.signal.aborted) setProgress(current => ({ ...current, [file.id]: position }))
        })))
    }).catch(() => { /* Do not expose another account's cache if identity is unknown. */ })
      .finally(() => clearTimeout(timeout))
    return () => { controller.abort(); clearTimeout(timeout) }
  }, [books])

  const grouped = useMemo(() => {
    const groups = new Map<ReadingStatus, Book[]>()
    for (const book of books ?? []) {
      groups.set(book.reading_status, [...(groups.get(book.reading_status) ?? []), book])
    }
    return groups
  }, [books])

  return (
    <main className="library-page mx-auto max-w-2xl px-6 py-16 sm:py-24">
      <SEO title="书架" description="正在阅读、读过与想读的书。" path="/books" />
      <header className="library-header">
        <p>PERSONAL LIBRARY · 书房</p>
        <h1>枕边与案头</h1>
        <p>正在读、已经读过，以及留待日后相逢的书。</p>
        {owner && (
          <div className="mt-4 flex gap-4">
            <button type="button" className="owner-text-action" aria-pressed={editMode} onClick={() => setEditMode((on) => !on)}>
              <Pencil className="size-3.5" /> {editMode ? '完成编辑' : '编辑书架'}
            </button>
            <button type="button" className="owner-text-action" onClick={() => setEditing('new')}>
              <Plus className="size-3.5" /> 添加书籍
            </button>
          </div>
        )}
      </header>

      {!books && !error && <div role="status" aria-label="正在加载书架" className="library-grid">
        {Array.from({ length: 6 }, (_, index) => <div key={index} className="library-book animate-pulse motion-reduce:animate-none" aria-hidden="true">
          <span className="library-book-cover opacity-20" />
          <span className="space-y-3 pb-3"><span className="block h-3 w-16 rounded bg-muted" /><span className="block h-4 w-full rounded bg-muted" /></span>
        </div>)}
      </div>}
      {error && <div className="py-8" role="alert"><p className="mb-3 text-sm text-destructive">书架暂时无法打开：{error}</p><Button variant="outline" onClick={() => void load()}>重试</Button></div>}
      {books?.length === 0 && <EmptyBookshelf />}

      <div className="library-groups">
        {(['reading', 'finished', 'want_to_read', 'paused'] as ReadingStatus[]).map((status) => {
          const items = grouped.get(status)
          if (!items?.length) return null
          return (
            <section className="library-group" key={status}>
              <header><h2>{STATUS[status]}</h2><span>{items.length}</span></header>
              <HoverSurface className="library-grid">
                {items.map((book, index) => <BookCard book={book} key={book.id} lazy={index >= 4} progress={progress} onEdit={owner && editMode ? () => setEditing(book) : undefined} />)}
              </HoverSurface>
            </section>
          )
        })}
      </div>

      {owner && (
        <Suspense fallback={null}>
          <BookEditDialog book={editing} onClose={() => setEditing(null)} onChanged={load} />
        </Suspense>
      )}
    </main>
  )
}
