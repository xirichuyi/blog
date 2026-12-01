import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useReducedMotion } from 'framer-motion'
import { cn } from '@/lib/utils'

export interface ArticleHeading {
  id: string
  text: string
  level: number
}

const HOVER_INTENT_MS = 110
const TEXT_HIGHLIGHT_DELAY_MS = 340

function findEntry(toc: HTMLElement | null, headingId: string) {
  return Array.from(toc?.querySelectorAll<HTMLElement>('.article-toc-entry') ?? [])
    .find((entry) => entry.dataset.headingId === headingId)
}

/** Desktop table of contents with a sliding highlight and a per-section progress rail. */
export function ArticleToc({
  headings,
  activeId,
  tocRef,
  progressRef,
  onSelect,
  children,
}: {
  headings: ArticleHeading[]
  activeId: string
  tocRef: RefObject<HTMLElement>
  progressRef: RefObject<HTMLSpanElement>
  onSelect: (headingId: string) => void
  /** Rendered below the list, inside the same scroll viewport. */
  children?: ReactNode
}) {
  const reduceMotion = useReducedMotion()
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [highlightedId, setHighlightedId] = useState<string | null>(null)
  const pillRef = useRef<HTMLSpanElement>(null)
  const pillReadyRef = useRef(false)
  const hoverTimerRef = useRef<number>()

  useEffect(() => () => window.clearTimeout(hoverTimerRef.current), [])

  // The text highlight trails the pill so a quick sweep does not flash every entry.
  useEffect(() => {
    const timer = window.setTimeout(() => setHighlightedId(hoveredId), reduceMotion ? 0 : TEXT_HIGHLIGHT_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [hoveredId, reduceMotion])

  useEffect(() => {
    const toc = tocRef.current
    const pill = pillRef.current
    const target = findEntry(toc, hoveredId || activeId)
    if (!toc || !pill) return
    if (!target) {
      pill.style.opacity = '0'
      return
    }

    const updatePill = () => {
      // The first placement must not slide in from the corner.
      if (!pillReadyRef.current) pill.style.transition = 'none'
      pill.style.opacity = '1'
      // Position by transform so the move is composited rather than laid out.
      pill.style.transform = `translate3d(${target.offsetLeft}px, ${target.offsetTop}px, 0)`
      pill.style.height = `${target.offsetHeight}px`
      pill.style.width = `${target.offsetWidth}px`
      if (!pillReadyRef.current) {
        void pill.offsetHeight
        pill.style.transition = ''
        pillReadyRef.current = true
      }
    }

    updatePill()
    const resizeObserver = new ResizeObserver(updatePill)
    resizeObserver.observe(toc)
    return () => resizeObserver.disconnect()
  }, [activeId, hoveredId, tocRef])

  // Reveal only entries outside the viewport. Animating the scroll container
  // towards its centre while the pill also animates moves two coordinate
  // systems at once, making the highlight reverse direction near the edges.
  useEffect(() => {
    const toc = tocRef.current
    const viewport = toc?.parentElement
    if (!toc || !viewport || toc.matches(':hover')) return
    const active = findEntry(toc, activeId)
    if (!active) return
    const top = toc.offsetTop + active.offsetTop
    const bottom = top + active.offsetHeight
    const margin = 4
    let next = viewport.scrollTop
    if (top < next + margin) next = top - margin
    else if (bottom > next + viewport.clientHeight - margin) next = bottom - viewport.clientHeight + margin
    next = Math.max(0, Math.min(viewport.scrollHeight - viewport.clientHeight, next))
    if (Math.abs(next - viewport.scrollTop) > 1) viewport.scrollTo({ top: next, behavior: 'instant' })
  }, [activeId, tocRef])

  const preview = (headingId: string) => {
    window.clearTimeout(hoverTimerRef.current)
    hoverTimerRef.current = window.setTimeout(() => setHoveredId(headingId), HOVER_INTENT_MS)
  }

  const stopPreview = () => {
    window.clearTimeout(hoverTimerRef.current)
    setHoveredId(null)
  }

  return (
    <aside className="article-aside hidden lg:block">
      <div className="article-aside-inner">
        <nav ref={tocRef} className="article-toc" aria-label="Table of contents">
          <div className="article-toc-list" onMouseLeave={stopPreview}>
            <span ref={pillRef} className="article-toc-pill" aria-hidden="true" />
            <span className="article-toc-progress-timeline" aria-hidden="true">
              <span ref={progressRef} className="article-toc-progress-fill" />
            </span>
            {headings.map((heading) => (
              <button
                key={heading.id}
                onClick={() => onSelect(heading.id)}
                onMouseEnter={() => preview(heading.id)}
                aria-current={activeId === heading.id ? 'location' : undefined}
                data-heading-id={heading.id}
                title={heading.text}
                className={cn(
                  'article-toc-entry',
                  (highlightedId ?? activeId) === heading.id && 'highlighted',
                  heading.level === 3 && 'level-three',
                )}
              >
                <span>{heading.text}</span>
              </button>
            ))}
          </div>
        </nav>
        {children}
      </div>
    </aside>
  )
}
