import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

const PROGRESS_IS_CSS_DRIVEN = typeof CSS !== 'undefined'
  && CSS.supports('animation-timeline: view()')
  && CSS.supports('timeline-scope: --article-read')

/** Line below the viewport top at which a heading counts as the current section. */
export const ACTIVE_HEADING_OFFSET = 120

/** A programmatic scroll counts as finished after this long without scroll events. */
const SCROLL_IDLE_MS = 160
/** Upper bound for a locked jump, in case the browser never settles. */
const LOCK_MAX_MS = 3000
const USER_SCROLL_EVENTS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const

interface ArticleScrollRefs {
  contentRef: RefObject<HTMLElement>
  progressRef: RefObject<HTMLElement>
  tocRef: RefObject<HTMLElement>
  tocProgressRef: RefObject<HTMLElement>
}

/**
 * Tracks the current heading and drives the reading progress bars.
 * Positions are cached and re-measured only on resize, and the bars are
 * written directly to the DOM so scrolling never re-renders the Markdown.
 *
 * `measureKey` must change whenever the content or the TOC is remounted.
 *
 * `lockTo(id)` pins the current heading while a TOC jump scrolls the page, so
 * the sections passed on the way do not each take the highlight. The lock
 * ends once scrolling settles or as soon as the reader scrolls by hand.
 */
export function useArticleScroll(
  { contentRef, progressRef, tocRef, tocProgressRef }: ArticleScrollRefs,
  measureKey: unknown,
): { activeId: string; lockTo: (headingId: string) => void } {
  const [activeId, setActiveId] = useState('')
  const lockedIdRef = useRef<string | null>(null)
  const lockControlRef = useRef<{ start: () => void } | null>(null)

  useEffect(() => {
    const content = contentRef.current
    if (!content) return

    const headingElements = Array.from(content.querySelectorAll<HTMLElement>('h2, h3'))
    let headingOffsets: Array<{ id: string; top: number }> = []
    // TOC entry boxes are cached with the heading offsets so a scroll frame
    // only writes styles and never forces a layout read.
    let tocEntriesById = new Map<string, { top: number; height: number }>()
    let contentStart = 0
    let contentEnd = 1
    let contentDistance = 1
    let frame = 0
    let renderedId = ''
    let renderedClip = ''
    const commit = (id: string, clip: string | null) => {
      if (id !== renderedId) {
        renderedId = id
        setActiveId(id)
      }
      if (clip !== null && clip !== renderedClip && tocProgressRef.current) {
        renderedClip = clip
        tocProgressRef.current.style.clipPath = clip
      }
    }

    const measure = () => {
      const scrollY = window.scrollY
      const contentRect = content.getBoundingClientRect()
      contentStart = contentRect.top + scrollY - ACTIVE_HEADING_OFFSET
      contentEnd = contentRect.top + scrollY + content.offsetHeight
      contentDistance = Math.max(1, content.offsetHeight - window.innerHeight * 0.45)
      headingOffsets = headingElements.map((element) => ({
        id: element.id,
        top: element.getBoundingClientRect().top + scrollY,
      }))
      tocEntriesById = new Map(
        Array.from(tocRef.current?.querySelectorAll<HTMLElement>('.article-toc-entry') ?? [])
          .flatMap((entry) => {
            const headingId = entry.dataset.headingId
            return headingId ? [[headingId, { top: entry.offsetTop, height: entry.offsetHeight }] as const] : []
          }),
      )
    }

    const render = () => {
      frame = 0
      const scrollY = window.scrollY
      // Browsers with scroll-driven animations move the bar themselves (styles/article.css).
      if (progressRef.current && !PROGRESS_IS_CSS_DRIVEN) {
        const ratio = Math.min(1, Math.max(0, (scrollY - contentStart) / contentDistance))
        progressRef.current.style.transform = `scaleX(${ratio})`
      }

      if (headingOffsets.length === 0) return

      const target = scrollY + ACTIVE_HEADING_OFFSET
      let low = 0
      let high = headingOffsets.length - 1
      let match = 0
      while (low <= high) {
        const middle = Math.floor((low + high) / 2)
        if (headingOffsets[middle].top <= target) {
          match = middle
          low = middle + 1
        } else {
          high = middle - 1
        }
      }

      const atPageEnd = window.innerHeight + scrollY >= document.documentElement.scrollHeight - 30
      const current = atPageEnd ? headingOffsets.at(-1)! : headingOffsets[match]
      let sectionProgress = 1
      if (!atPageEnd) {
        const nextTop = headingOffsets[match + 1]?.top ?? contentEnd
        sectionProgress = Math.min(1, Math.max(0, (target - current.top) / Math.max(1, nextTop - current.top)))
      }

      const lockedId = lockedIdRef.current
      if (lockedId && headingOffsets.some((heading) => heading.id === lockedId)) {
        const tocEntry = tocEntriesById.get(lockedId)
        commit(lockedId, tocEntry ? `inset(0 0 calc(100% - ${tocEntry.top}px) 0)` : null)
        return
      }

      const tocEntry = tocEntriesById.get(current.id)
      // Half-pixel steps: finer changes are invisible but would still restyle.
      const progressHeight = tocEntry ? Math.round((tocEntry.top + sectionProgress * tocEntry.height) * 2) / 2 : 0
      commit(current.id, tocEntry ? `inset(0 0 calc(100% - ${progressHeight}px) 0)` : null)
    }

    const scheduleRender = () => {
      if (frame === 0) frame = window.requestAnimationFrame(render)
    }
    const measureAndRender = () => {
      measure()
      scheduleRender()
    }

    let idleTimer = 0
    let maxTimer = 0
    const unlock = () => {
      window.clearTimeout(idleTimer)
      window.clearTimeout(maxTimer)
      USER_SCROLL_EVENTS.forEach((type) => window.removeEventListener(type, unlock))
      if (lockedIdRef.current === null) return
      lockedIdRef.current = null
      scheduleRender()
    }
    const armIdle = () => {
      window.clearTimeout(idleTimer)
      idleTimer = window.setTimeout(unlock, SCROLL_IDLE_MS)
    }
    lockControlRef.current = {
      start: () => {
        armIdle()
        window.clearTimeout(maxTimer)
        maxTimer = window.setTimeout(unlock, LOCK_MAX_MS)
        USER_SCROLL_EVENTS.forEach((type) => window.addEventListener(type, unlock, { passive: true }))
        scheduleRender()
      },
    }
    const onScroll = () => {
      if (lockedIdRef.current !== null) armIdle()
      scheduleRender()
    }

    measureAndRender()
    const resizeObserver = new ResizeObserver(measureAndRender)
    resizeObserver.observe(content)
    if (tocRef.current) resizeObserver.observe(tocRef.current)
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', measureAndRender)

    return () => {
      unlock()
      lockControlRef.current = null
      resizeObserver.disconnect()
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', measureAndRender)
      if (frame !== 0) window.cancelAnimationFrame(frame)
    }
  }, [contentRef, progressRef, tocRef, tocProgressRef, measureKey])

  const lockTo = useCallback((headingId: string) => {
    lockedIdRef.current = headingId
    setActiveId(headingId)
    lockControlRef.current?.start()
  }, [])

  return { activeId, lockTo }
}
