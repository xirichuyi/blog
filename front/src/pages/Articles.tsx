import { HoverSurface } from '@/components/HoverSurface'
import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Lock, PenLine } from 'lucide-react'
import { listArticles, getCategories, getTags, toArticle, type Article, type Category, type Tag } from '@/services/api'
import { adminListPosts, POST_STATUS } from '@/services/admin'
import { useAdminAuth } from '@/providers/admin-auth'
import { Skeleton } from '@/components/ui/skeleton'
import { useLockedArticleGate } from '@/components/article/ArticleLock'
import { cn } from '@/lib/utils'

type Filter = { type: 'category' | 'tag' | null; value: string | null }

/** A filter handed over by a link, such as a category or tag chosen in the site search. */
function linkedFilter(state: unknown): Filter | null {
  const filter = (state as { filter?: Filter } | null)?.filter
  return filter && (filter.type === 'category' || filter.type === 'tag') && typeof filter.value === 'string' ? filter : null
}

/** What the owner sees beside an unpublished title; drafts and private posts alike are only theirs to see. */
const UNPUBLISHED: Record<number, string> = { [POST_STATUS.Draft]: '仅自己可见', [POST_STATUS.Private]: '仅自己可见' }

type ListedArticle = Article & { status?: number }

/** The owner's list includes drafts and private posts; visitors get the published ones. */
async function loadArticles(owner: boolean): Promise<ListedArticle[]> {
  if (!owner) return (await listArticles({ pageSize: 500 })).articles
  const posts = await adminListPosts()
  return posts
    .filter((post) => post.status !== POST_STATUS.Deleted)
    .map((post) => ({ ...toArticle(post), status: post.status }))
}

/** 归档左栏日期:MM-DD。 */
function monthDay(raw?: string) {
  if (!raw) return '—'
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return '—'
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function Pill({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'rounded-full border px-3 py-1 text-xs transition-colors',
        active
          ? 'border-primary/40 bg-primary/10 text-primary'
          : 'border-border/80 bg-background/40 text-muted-foreground hover:border-primary/30 hover:text-primary'
      )}
    >
      {children}
    </button>
  )
}

export default function Articles() {
  const { loading: authLoading, session } = useAdminAuth()
  const owner = Boolean(session)
  const { gate, dialog } = useLockedArticleGate()
  const [all, setAll] = useState<ListedArticle[] | null>(null)
  const [cats, setCats] = useState<Category[]>([])
  const [tags, setTags] = useState<Tag[]>([])
  const location = useLocation()
  const [filter, setFilter] = useState<Filter>(() => linkedFilter(location.state) ?? { type: null, value: null })

  // Also when the archive is already open and the search picks another term.
  useEffect(() => {
    const linked = linkedFilter(location.state)
    if (linked) setFilter(linked)
  }, [location.key, location.state])

  useEffect(() => {
    if (authLoading) return
    let cancelled = false
    Promise.all([loadArticles(owner), getCategories(), getTags()])
      .then(([a, c, t]) => {
        if (cancelled) return
        setAll(a)
        setCats(c)
        setTags(t)
      })
      .catch(() => !cancelled && setAll([]))
    return () => { cancelled = true }
  }, [authLoading, owner])

  const filtered = useMemo(() => {
    const l = all ?? []
    if (filter.type === 'category') return l.filter((a) => a.category === filter.value)
    if (filter.type === 'tag') return l.filter((a) => a.tags.includes(filter.value!))
    return l
  }, [all, filter])

  const groups = useMemo(() => {
    const byYear = new Map<string, ListedArticle[]>()
    for (const article of filtered) {
      const year = article.rawDate ? String(new Date(article.rawDate).getFullYear()) : '—'
      const items = byYear.get(year)
      if (items) items.push(article)
      else byYear.set(year, [article])
    }
    const g = Array.from(byYear, ([year, items]) => ({ year, items }))
    g.sort((a, b) => b.year.localeCompare(a.year))
    return g
  }, [filtered])

  return (
    <div className="mx-auto max-w-2xl px-6 py-16 sm:py-24">
      {dialog}

      <header className="public-page-head">
        <p className="literary-kicker">ARCHIVE · 文稿</p>
        <h1>文章归档</h1>
        <p>时间把零散的思绪收拢成页。这里共有 {all?.length ?? 0} 篇文章，可以按分类或标签慢慢翻阅。</p>
        {owner && (
          <Link to="/article/new" className="owner-text-action mt-4">
            <PenLine className="size-3.5" /> 写新文章
          </Link>
        )}
      </header>

      <div className="mb-8 flex flex-wrap gap-2 border-b border-border/70 pb-6">
        <Pill active={filter.type === null} onClick={() => setFilter({ type: null, value: null })}>
          全部
        </Pill>
        {cats.map((c) => (
          <Pill
            key={c.id}
            active={filter.type === 'category' && filter.value === c.name}
            onClick={() => setFilter({ type: 'category', value: c.name })}
          >
            {c.name}
          </Pill>
        ))}
        {tags.map((t) => (
          <Pill
            key={`t-${t.id}`}
            active={filter.type === 'tag' && filter.value === t.name}
            onClick={() => setFilter({ type: 'tag', value: t.name })}
          >
            #{t.name}
          </Pill>
        ))}
      </div>

      {!all ? (
        <div className="space-y-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full rounded-xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <p className="text-muted-foreground">No posts match this filter.</p>
      ) : (
        <div className="space-y-10">
          {groups.map((g) => (
            <section key={g.year}>
              {/* 年份分段标题:无 icon,大字 + 计数 + 细分隔线 */}
              <div className="mb-2 flex items-baseline justify-between border-b border-border/70 pb-2">
                <h2 className="font-[var(--font-literary)] text-lg font-semibold tracking-wide tabular-nums">{g.year}</h2>
                <span className="text-xs tabular-nums text-muted-foreground">{g.items.length}</span>
              </div>

              {/* 归档行:左侧固定日期栏 + 标题,hover 由浅变深 */}
              <HoverSurface>
              <ul>
                {g.items.map((a) => (
                  <li key={a.id}>
                    <Link
                      to={`/article/${a.id}`}
                      onClick={gate(a)}
                      data-cover-src={a.coverImage}
                      className="hover-list-item group flex items-baseline gap-4 rounded-md px-2 py-2"
                    >
                      <span className="w-12 shrink-0 text-xs tabular-nums text-muted-foreground/70">
                        {monthDay(a.rawDate)}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[15px] text-foreground/60 transition-colors group-hover:text-foreground">
                        {a.title}
                      </span>
                      {a.status !== undefined && UNPUBLISHED[a.status] && (
                        <span className="shrink-0 self-center rounded-full border border-primary/30 px-1.5 text-[10px] text-primary">{UNPUBLISHED[a.status]}</span>
                      )}
                      {a.locked && <Lock className="size-3 shrink-0 self-center text-muted-foreground/70" aria-label="加密文章" />}
                    </Link>
                  </li>
                ))}
              </ul>
              </HoverSurface>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
