import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown, Loader2, Plus, Trash2, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import type { Category, Tag } from '@/services/api'

/** What a picker asks the editor to confirm deleting. */
export interface TermToDelete {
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
 * Closes a floating panel on a press outside `root` or on Esc, wherever focus
 * is, unless a confirmation dialog it opened takes them first.
 */
export function useDismiss(open: boolean, root: React.RefObject<HTMLElement | null>, close: () => void) {
  const closeRef = useRef(close)
  closeRef.current = close
  useEffect(() => {
    if (!open) return
    const press = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node) && !insideDialog(event.target)) closeRef.current()
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('[role="alertdialog"]')) closeRef.current()
    }
    document.addEventListener('pointerdown', press)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', press)
      document.removeEventListener('keydown', escape)
    }
  }, [open, root])
}

/**
 * The tag row under the title, made of the reading page's own chips. Adding
 * opens a small floating picker, so nothing below the row moves.
 */
export function TagPicker({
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

  useDismiss(open, rootRef, () => setOpen(false))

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

/** The kicker's category, chosen or created in place, like tags. */
export function CategoryPicker({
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
    if (!open) setQuery('')
  }, [open])
  useDismiss(open, rootRef, () => setOpen(false))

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
