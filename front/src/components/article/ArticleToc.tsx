import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useReducedMotion } from 'framer-motion'
import { cn } from '@/lib/utils'

export interface ArticleHeading {
  id: string
  text: string
  level: number
}

const HOVER_INTENT_MS = 110
const TEXT_HIGHLIGHT_DELAY_MS = 340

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

  // Entry boxes, read once per resize. Highlighting only changes colour, so a
  // section change can place the pill and reveal the entry without forcing a
  // synchronous layout right after React has updated the classes.
  const geometryRef = useRef(new Map<string, { left: number; top: number; width: number; height: number }>())
  const viewportRef = useRef({ listTop: 0, scrollTop: 0, clientHeight: 0, scrollHeight: 0 })
  const targetIdRef = useRef('')
  targetIdRef.current = hoveredId || activeId

  const placePill = useCallback(() => {
    const pill = pillRef.current
    if (!pill) return
    const box = geometryRef.current.get(targetIdRef.current)
    if (!box) {
      pill.style.opacity = '0'
      return
    }
    // The first placement must not slide in from the corner.
    if (!pillReadyRef.current) pill.style.transition = 'none'
    pill.style.opacity = '1'
    // Position by transform so the move is composited rather than laid out.
    pill.style.transform = `translate3d(${box.left}px, ${box.top}px, 0)`
    pill.style.height = `${box.height}px`
    pill.style.width = `${box.width}px`
    if (!pillReadyRef.current) {
      void pill.offsetHeight
      pill.style.transition = ''
      pillReadyRef.current = true
    }
  }, [])

  useEffect(() => {
    const toc = tocRef.current
    const viewport = toc?.parentElement
    if (!toc || !viewport) return
    const onViewportScroll = () => { viewportRef.current.scrollTop = viewport.scrollTop }
    const measure = () => {
      viewportRef.current = {
        listTop: toc.offsetTop,
        scrollTop: viewport.scrollTop,
        clientHeight: viewport.clientHeight,
        scrollHeight: viewport.scrollHeight,
      }
      const geometry = new Map<string, { left: number; top: number; width: number; height: number }>()
      toc.querySelectorAll<HTMLElement>('.article-toc-entry').forEach((entry) => {
        const headingId = entry.dataset.headingId
        if (headingId) geometry.set(headingId, { left: entry.offsetLeft, top: entry.offsetTop, width: entry.offsetWidth, height: entry.offsetHeight })
      })
      geometryRef.current = geometry
      placePill()
    }
    measure()
    const resizeObserver = new ResizeObserver(measure)
    resizeObserver.observe(toc)
    resizeObserver.observe(viewport)
    viewport.addEventListener('scroll', onViewportScroll, { passive: true })
    return () => {
      resizeObserver.disconnect()
      viewport.removeEventListener('scroll', onViewportScroll)
    }
  }, [headings, placePill, tocRef])

  // Reveal only entries outside the viewport. Animating the scroll container
  // towards its centre while the pill also animates moves two coordinate
  // systems at once, making the highlight reverse direction near the edges.
  // Uses cached geometry, so a section change reads no layout.
  useEffect(() => {
    const toc = tocRef.current
    const viewport = toc?.parentElement
    if (!toc || !viewport || toc.matches(':hover')) return
    const box = geometryRef.current.get(activeId)
    if (!box) return
    const { listTop, scrollTop, clientHeight, scrollHeight } = viewportRef.current
    const top = listTop + box.top
    const bottom = top + box.height
    const margin = 4
    let next = scrollTop
    if (top < next + margin) next = top - margin
    else if (bottom > next + clientHeight - margin) next = bottom - clientHeight + margin
    next = Math.max(0, Math.min(scrollHeight - clientHeight, next))
    if (Math.abs(next - scrollTop) > 1) {
      viewport.scrollTo({ top: next, behavior: 'instant' })
      viewportRef.current.scrollTop = next
    }
  }, [activeId, tocRef])

  useEffect(placePill, [activeId, hoveredId, placePill])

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
