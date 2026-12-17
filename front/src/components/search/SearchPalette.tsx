import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import {
  ArrowUpRight,
  BookOpen,
  FileText,
  Globe,
  Folder,
  Hash,
  LayoutGrid,
  Loader2,
  Lock,
  Search,
  SunMoon,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { useAdminAuth } from '@/providers/admin-auth'
import { useTheme } from '@/providers/theme'
import { KIND_LABEL, loadSearchIndex, PAGES, type SearchIndex, type SearchItem, type SearchKind } from '@/lib/search'
import { excerpt, highlight, needles } from '@/lib/search/text'
import { cn } from '@/lib/utils'
import './search.css'

const ICON: Record<SearchKind, LucideIcon> = {
  command: SunMoon,
  page: LayoutGrid,
  post: FileText,
  project: Wrench,
  link: Globe,
  book: BookOpen,
  category: Folder,
  tag: Hash,
}

/** At most this many per group, so one kind cannot bury the others. */
const GROUP_LIMIT: Partial<Record<SearchKind, number>> = { post: 8 }
const DEFAULT_LIMIT = 4

const RECENT_KEY = 'chuyi:search-recent'
const RECENT_LIMIT = 5

function readRecent(): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

function rememberRecent(id: string) {
  const ids = [id, ...readRecent().filter((other) => other !== id)].slice(0, RECENT_LIMIT)
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(ids))
  } catch {
    // Private mode or a full quota: recents are a convenience only.
  }
}

interface Group {
  label: string
  items: SearchItem[]
}

/** Groups ranked results by kind; a group sits where its best result ranked. */
function group(results: SearchItem[]): Group[] {
  const groups = new Map<SearchKind, SearchItem[]>()
  for (const item of results) {
    const items = groups.get(item.kind) ?? []
    if (items.length < (GROUP_LIMIT[item.kind] ?? DEFAULT_LIMIT)) items.push(item)
    groups.set(item.kind, items)
  }
  return [...groups].map(([kind, items]) => ({ label: KIND_LABEL[kind], items }))
}

function Highlighted({ text, words }: { text: string; words: string[] }) {
  return (
    <>
      {highlight(text, words).map((segment, i) => (segment.match ? <mark key={i}>{segment.text}</mark> : segment.text))}
    </>
  )
}

/**
 * The site search: a floating panel in the manner of Spotlight and Raycast,
 * finding posts (with their full text), pages, projects and tools, the
 * bookmarked sites, books, categories, tags and a few actions. The index is built in
 * the browser on first use, so every keystroke answers at once.
 */
export default function SearchPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate()
  const { session, loading: authLoading } = useAdminAuth()
  const { toggle: toggleTheme } = useTheme()
  const owner = Boolean(session)
  const [index, setIndex] = useState<SearchIndex | null>(null)
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [recent, setRecent] = useState<string[]>([])
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open || authLoading) return
    let current = true
    setFailed(false)
    loadSearchIndex(owner)
      .then((built) => current && setIndex(built))
      .catch(() => current && setFailed(true))
    return () => { current = false }
  }, [authLoading, open, owner])

  useEffect(() => {
    if (!open) return
    setQuery('')
    setRecent(readRecent())
  }, [open])

  // The height the keyboard leaves visible, so on a phone the results end
  // above it and every one can be scrolled to.
  useEffect(() => {
    const viewport = window.visualViewport
    if (!open || !viewport) return
    const root = document.documentElement
    const fit = () => root.style.setProperty('--site-search-viewport', `${viewport.height}px`)
    fit()
    viewport.addEventListener('resize', fit)
    return () => {
      viewport.removeEventListener('resize', fit)
      root.style.removeProperty('--site-search-viewport')
    }
  }, [open])

  const trimmed = query.trim()
  const words = useMemo(() => needles(trimmed), [trimmed])

  const groups = useMemo<Group[]>(() => {
    if (trimmed) {
      if (!index) return []
      // The best result leads on its own, as Spotlight's top hit.
      const [top, ...rest] = index.search(trimmed)
      return top ? [{ label: '最佳匹配', items: [top] }, ...group(rest)] : []
    }
    // Before typing, like Spotlight, the bar alone; or what was opened lately.
    const recentItems = index ? recent.flatMap((id) => index.items.get(id) ?? []) : []
    return recentItems.length ? [{ label: '最近', items: recentItems }] : []
  }, [index, recent, trimmed])

  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups])

  useEffect(() => setActive(0), [trimmed, index])

  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [active])

  function choose(item: SearchItem | undefined) {
    if (!item) return
    rememberRecent(item.id)
    onOpenChange(false)
    if (item.action === 'toggle-theme') toggleTheme()
    else if (item.action === 'new-post') navigate('/article/new')
    else if (item.external) window.open(item.url, '_blank', 'noopener,noreferrer')
    else if (item.url) navigate(item.url, { state: item.state })
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    // Enter that confirms an input method's candidate is not a choice.
    if (event.nativeEvent.isComposing) return
    const move = (step: number) => {
      event.preventDefault()
      if (flat.length) setActive((value) => (value + step + flat.length) % flat.length)
    }
    if (event.key === 'ArrowDown' || (event.ctrlKey && event.key === 'n')) move(1)
    else if (event.key === 'ArrowUp' || (event.ctrlKey && event.key === 'p')) move(-1)
    else if (event.key === 'Enter') {
      event.preventDefault()
      choose(flat[active])
    }
  }

  const loading = Boolean(trimmed) && !index && !failed
  const activeId = flat[active] ? `search-option-${active}` : undefined
  let position = -1

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="site-search-overlay" />
        <DialogPrimitive.Content className="site-search" aria-describedby={undefined}>
          <DialogPrimitive.Title className="sr-only">搜索</DialogPrimitive.Title>
          <div className="site-search-bar">
            <Search aria-hidden="true" />
            <input
              ref={inputRef}
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={onKeyDown}
              placeholder="搜索"
              role="combobox"
              aria-label="搜索"
              aria-expanded={flat.length > 0}
              aria-controls="site-search-results"
              aria-activedescendant={activeId}
              aria-autocomplete="list"
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="go"
            />
            {loading && <Loader2 className="animate-spin" aria-label="正在载入" />}
          </div>

          {(flat.length > 0 || (trimmed && index) || failed) && (
            <div
              ref={listRef}
              id="site-search-results"
              role="listbox"
              aria-label="搜索结果"
              className="site-search-panel"
              // Scrolling the results on a phone puts the keyboard away, as iOS does.
              onTouchMove={() => inputRef.current?.blur()}
            >
              {groups.map((g) => (
                <div key={g.label} role="group" aria-label={g.label}>
                  <div className="site-search-group" aria-hidden="true">{g.label}</div>
                  {g.items.map((item) => {
                    position += 1
                    const at = position
                    const Icon = ICON[item.kind]
                    const passage = trimmed && item.text ? excerpt(item.text, words) : ''
                    return (
                      <div
                        key={item.id}
                        id={`search-option-${at}`}
                        role="option"
                        aria-selected={at === active}
                        data-active={at === active}
                        className="site-search-item"
                        onPointerMove={() => at !== active && setActive(at)}
                        onClick={() => choose(item)}
                      >
                        <span className="site-search-icon" data-kind={item.kind} aria-hidden="true"><Icon /></span>
                        <span className="min-w-0 flex-1">
                          <span className="site-search-title">
                            <span className="truncate"><Highlighted text={item.title} words={words} /></span>
                            {item.locked && <Lock className="size-3 shrink-0 opacity-70" aria-label="已加密" />}
                            {item.hidden && <span className="site-search-badge">仅自己可见</span>}
                          </span>
                          {/* Always a second line, so every row stands the same height. */}
                          <span className="site-search-sub">
                            {passage ? <Highlighted text={passage} words={words} /> : item.meta || KIND_LABEL[item.kind]}
                          </span>
                        </span>
                        {item.external
                          ? <ArrowUpRight className="site-search-trail" aria-label="在新标签页打开" />
                          : <span className="site-search-trail site-search-kind" aria-hidden="true">{KIND_LABEL[item.kind]}</span>}
                      </div>
                    )
                  })}
                </div>
              ))}

              {trimmed && index && flat.length === 0 && (
                <p className="site-search-empty">
                  没有找到「{trimmed}」。换个说法，或者去<button type="button" onClick={() => choose(PAGES[1])}>文章归档</button>看看。
                </p>
              )}
              {failed && <p className="site-search-empty">搜索暂时不可用，请稍后再试。</p>}
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
