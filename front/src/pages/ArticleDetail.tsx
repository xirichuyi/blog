import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Focus,
  List,
  Lock,
  LockOpen,
  AlertCircle,
  Share2,
} from 'lucide-react'
import {
  getAdjacentArticles,
  getArticle,
  stripMarkdown,
  type AdjacentArticles,
  type Article,
} from '@/services/api'
import { Markdown } from '@/components/Markdown'
import { SEO } from '@/components/SEO'
import { PageLoading } from '@/components/PageLoading'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { MagneticBackButton } from '@/components/MagneticBackButton'
import { GiscusComments } from '@/components/GiscusComments'
import { ArticleLock } from '@/components/ArticleLock'
import { ArticleToc, type ArticleHeading } from '@/components/article/ArticleToc'
import { ACTIVE_HEADING_OFFSET, useArticleScroll } from '@/components/article/useArticleScroll'
import {
  useAdjacentArticleKeys,
  useBackDockPosition,
  useCoverLightbox,
  useReadingScrollDirection,
} from '@/components/article/article-hooks'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useSiteUI } from '@/lib/site-ui'
import { cn } from '@/lib/utils'

function isAbort(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError'
}

export default function ArticleDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { zen, toggleZen, exitZen } = useSiteUI()
  const [article, setArticle] = useState<Article | null>(null)
  const [adjacent, setAdjacent] = useState<AdjacentArticles>({})
  const [error, setError] = useState<string | null>(null)
  const [headings, setHeadings] = useState<ArticleHeading[]>([])
  const [shared, setShared] = useState(false)
  const [tocSheetOpen, setTocSheetOpen] = useState(false)
  const [coverFailed, setCoverFailed] = useState(false)
  const [coverSize, setCoverSize] = useState({ width: 0, height: 0 })
  const contentRef = useRef<HTMLDivElement>(null)
  const mainRef = useRef<HTMLElement>(null)
  const backDockRef = useRef<HTMLDivElement>(null)
  const coverRef = useRef<HTMLDivElement>(null)
  const tocRef = useRef<HTMLElement>(null)
  const tocProgressRef = useRef<HTMLSpanElement>(null)
  const progressRef = useRef<HTMLDivElement>(null)
  const shareTimerRef = useRef<number>()
  const reduceMotion = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, [])

  const showToc = headings.length > 0 && !zen

  useEffect(() => {
    if (!id) return
    const controller = new AbortController()
    setArticle(null)
    setAdjacent({})
    setHeadings([])
    setError(null)
    setCoverFailed(false)
    setCoverSize({ width: 0, height: 0 })
    Promise.all([
      getArticle(id, controller.signal),
      getAdjacentArticles(id, controller.signal).catch((error: unknown) => {
        if (isAbort(error)) throw error
        return {}
      }),
    ])
      .then(([nextArticle, nextAdjacent]) => {
        setArticle(nextArticle)
        setAdjacent(nextAdjacent)
      })
      .catch((error: unknown) => {
        if (isAbort(error)) return
        setError(error instanceof Error ? error.message : String(error))
      })

    return () => controller.abort()
  }, [id])

  useEffect(
    () => () => {
      exitZen()
      window.clearTimeout(shareTimerRef.current)
    },
    [exitZen],
  )

  // After markdown renders, read heading IDs (set by rehype-slug) from the DOM.
  useLayoutEffect(() => {
    if (!article || !contentRef.current) return
    const nodes = Array.from(contentRef.current.querySelectorAll<HTMLElement>('h2, h3'))
    setHeadings(nodes.map((h) => ({ id: h.id, text: h.textContent || '', level: h.tagName === 'H2' ? 2 : 3 })))
  }, [article])

  const { activeId, lockTo } = useArticleScroll(
    { contentRef, progressRef, tocRef, tocProgressRef },
    // Re-measure when the body or the TOC (hidden in focus mode) is remounted.
    `${article?.id}:${article?.unlocked}:${headings.length}:${showToc}`,
  )
  useBackDockPosition(mainRef, backDockRef, `${article?.id}:${showToc}`)
  useCoverLightbox(coverRef, article?.coverImage)
  useReadingScrollDirection(id)
  useAdjacentArticleKeys(adjacent)

  // Summaries scan the whole body; keep them out of the per-section re-renders.
  const description = useMemo(() => {
    if (!article) return ''
    return article.locked ? '这篇文章已加密，输入访问密码后可阅读。' : stripMarkdown(article.content, 150)
  }, [article])

  const readMinutes = useMemo(() => {
    if (!article) return 1
    const text = stripMarkdown(article.content, Number.MAX_SAFE_INTEGER)
    return Math.max(1, Math.ceil(text.length / 500))
  }, [article])

  const goTo = (headingId: string) => {
    const el = document.getElementById(headingId)
    // Land just inside the active-heading line; scrollIntoView adds root
    // scroll-padding to heading scroll-margin and can leave the prior
    // section selected after a TOC click.
    if (el) {
      // Hold the highlight on the destination so the sections passed on the
      // way do not each take it while the page glides there.
      if (!reduceMotion) lockTo(headingId)
      window.scrollTo({
        top: window.scrollY + el.getBoundingClientRect().top - (ACTIVE_HEADING_OFFSET - 8),
        behavior: reduceMotion ? 'auto' : 'smooth',
      })
    }
  }

  const share = async () => {
    if (!article) return
    const url = window.location.href
    try {
      if (navigator.share) {
        await navigator.share({ title: article.title, text: stripMarkdown(article.content, 100), url })
      } else {
        await navigator.clipboard.writeText(url)
      }
      setShared(true)
      window.clearTimeout(shareTimerRef.current)
      shareTimerRef.current = window.setTimeout(() => setShared(false), 1600)
    } catch {
      // The native share sheet was dismissed.
    }
  }

  const goBack = () => {
    const historyIndex = window.history.state?.idx
    if (typeof historyIndex === 'number' && historyIndex > 0) {
      navigate(-1)
      return
    }
    navigate('/articles', { replace: true })
  }

  if (error) {
    return (
      <div className="container mx-auto flex max-w-md flex-col items-center gap-4 py-24 text-center">
        <AlertCircle className="size-12 text-destructive" />
        <div>
          <h2 className="text-xl font-semibold">Article not found</h2>
          <p className="mt-1 text-sm text-muted-foreground">{error}</p>
        </div>
        <Button onClick={() => navigate('/articles')}>
          <ArrowLeft /> Back to articles
        </Button>
      </div>
    )
  }

  if (!article) {
    return <PageLoading />
  }

  // Password-protected and not yet opened: the server has not sent the body.
  const sealed = article.locked && !article.unlocked

  return (
    <div className="article-page container py-10 sm:py-14">
      <div ref={backDockRef} className="article-back-dock">
        <MagneticBackButton onClick={goBack} />
      </div>
      <SEO
        title={article.title}
        description={description}
        path={`/article/${article.id}`}
        image={article.coverImage}
        type="article"
        publishedAt={article.rawDate}
        modifiedAt={article.updatedAt}
        section={article.category}
        tags={article.tags}
      />
      <div
        ref={progressRef}
        className="article-progress fixed inset-x-0 top-0 z-[70] h-0.5 origin-left transition-transform duration-150"
        style={{ transform: 'scaleX(0)' }}
        aria-hidden="true"
      />

      <div
        className={cn(
          'article-grid grid grid-cols-1 gap-10 lg:gap-8',
          showToc && 'lg:grid-cols-[minmax(0,1fr)_160px] xl:grid-cols-[64px_minmax(0,1fr)_160px]'
        )}
      >
        {showToc && (
          <aside className="article-chapter-rail hidden xl:flex" aria-label="Article number">
            <span>ARTICLE</span>
            <strong>{String(article.id).padStart(2, '0').slice(-2)}</strong>
            <i aria-hidden="true" />
            <span>CHUYI NOTES</span>
          </aside>
        )}

        <article ref={mainRef} className="article-main article-enter mx-auto w-full min-w-0 max-w-[680px]">
          <div className="article-actions article-reveal mb-8 flex items-center justify-end gap-2">
            <div className="flex items-center gap-1">
              {headings.length > 1 && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 rounded-full lg:hidden"
                  onClick={() => setTocSheetOpen(true)}
                  aria-label="Table of contents"
                  title="目录"
                >
                  <List />
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-full"
                onClick={share}
                aria-label={shared ? 'Link copied' : 'Share article'}
                title={shared ? 'Link copied' : 'Share'}
              >
                {shared ? <Check /> : <Share2 />}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-full"
                onClick={toggleZen}
                aria-label={zen ? 'Exit focus mode' : 'Enter focus mode'}
                aria-pressed={zen}
                title={zen ? 'Exit focus mode' : 'Focus mode'}
              >
                <Focus />
              </Button>
            </div>
          </div>

          <div className="article-kicker article-reveal mb-5 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>{article.category}</span>
            <i aria-hidden="true" />
            <span>{article.date}</span>
            {sealed ? (
              <span className="inline-flex items-center gap-1">
                <Lock className="size-3.5" /> 已加密
              </span>
            ) : (
              <span className="inline-flex items-center gap-1">
                <Clock3 className="size-3.5" /> {readMinutes} min read
              </span>
            )}
            {article.unlocked && (
              <span className="inline-flex items-center gap-1">
                <LockOpen className="size-3.5" /> 已解锁
              </span>
            )}
          </div>

          <h1 className="article-title article-reveal">{article.title}</h1>

          {article.tags.length > 0 && (
            <div className="article-tags article-reveal mt-5 flex flex-wrap gap-2">
              {article.tags.map((t) => (
                <Badge key={t} variant="outline">
                  {t}
                </Badge>
              ))}
            </div>
          )}

          {article.coverImage && !coverFailed && (
            <div
              ref={coverRef}
              className="article-cover article-reveal mt-9 overflow-hidden rounded-xl"
            >
              <a
                href={article.coverImage}
                className="block cursor-zoom-in"
                data-zoomable="true"
                data-pswp-width={coverSize.width || undefined}
                data-pswp-height={coverSize.height || undefined}
                aria-label="View full-size image"
              >
                <img
                  src={article.coverImage}
                  alt={article.title}
                  className="block max-h-[30rem] w-full object-cover"
                  onLoad={(event) =>
                    setCoverSize({
                      width: event.currentTarget.naturalWidth,
                      height: event.currentTarget.naturalHeight,
                    })
                  }
                  onError={() => setCoverFailed(true)}
                />
              </a>
            </div>
          )}

          <Separator className="article-separator article-reveal my-9" />

          {sealed ? (
            <ArticleLock articleId={article.id} onUnlocked={setArticle} />
          ) : (
            <div ref={contentRef} className="article-read-body">
              <Markdown content={article.content} />
            </div>
          )}

          {(adjacent.newer || adjacent.older) && (
            <nav className="article-pagination mt-20 grid gap-3 pt-7 sm:grid-cols-2" aria-label="Article navigation">
              {adjacent.older ? (
                <button
                  type="button"
                  onClick={() => navigate(`/article/${adjacent.older!.id}`)}
                  className="group rounded-xl p-4 text-left transition-colors"
                >
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <ChevronLeft className="size-3.5" /> Older · J
                  </span>
                  <span className="mt-1 block truncate text-sm font-medium">{adjacent.older.title}</span>
                </button>
              ) : (
                <span />
              )}
              {adjacent.newer && (
                <button
                  type="button"
                  onClick={() => navigate(`/article/${adjacent.newer!.id}`)}
                  className="group rounded-xl p-4 text-right transition-colors"
                >
                  <span className="flex items-center justify-end gap-1 text-xs text-muted-foreground">
                    K · Newer <ChevronRight className="size-3.5" />
                  </span>
                  <span className="mt-1 block truncate text-sm font-medium">{adjacent.newer.title}</span>
                </button>
              )}
            </nav>
          )}

          {!sealed && (
            <div className="mt-12">
              <GiscusComments term={article.title} />
            </div>
          )}
        </article>

        <Sheet open={tocSheetOpen} onOpenChange={setTocSheetOpen}>
          <SheetContent side="bottom" className="max-h-[75dvh] overflow-y-auto rounded-t-2xl lg:hidden">
            <SheetHeader className="text-left">
              <SheetTitle>目录</SheetTitle>
              <SheetDescription className="sr-only">跳转到文章中的章节</SheetDescription>
            </SheetHeader>
            <nav className="mt-3 flex flex-col pb-4" aria-label="Table of contents">
              {headings.map((heading) => (
                <button
                  key={heading.id}
                  type="button"
                  aria-current={activeId === heading.id ? 'location' : undefined}
                  className={cn(
                    'rounded-md px-3 py-2.5 text-left text-sm leading-snug text-muted-foreground transition-colors active:bg-secondary',
                    heading.level === 3 && 'pl-7',
                    activeId === heading.id && 'bg-secondary font-medium text-foreground',
                  )}
                  onClick={() => {
                    setTocSheetOpen(false)
                    // Let the sheet release its scroll lock before moving the page.
                    window.setTimeout(() => goTo(heading.id), 250)
                  }}
                >
                  {heading.text}
                </button>
              ))}
            </nav>
          </SheetContent>
        </Sheet>

        {showToc && (
          <ArticleToc headings={headings} activeId={activeId} tocRef={tocRef} progressRef={tocProgressRef} onSelect={goTo}>
            {headings.length <= 8 && (
              <div className="article-aside-meta">
                <dl>
                  <div>
                    <dt>Category</dt>
                    <dd>{article.category}</dd>
                  </div>
                  {article.tags.length > 0 && (
                    <div>
                      <dt>Tags</dt>
                      <dd>{article.tags.join(', ')}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Reading time</dt>
                    <dd>{readMinutes} min read</dd>
                  </div>
                  <div>
                    <dt>Published</dt>
                    <dd>{article.date}</dd>
                  </div>
                </dl>
              </div>
            )}
          </ArticleToc>
        )}
      </div>
    </div>
  )
}
