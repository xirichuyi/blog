import { useEffect, useState, type RefObject } from 'react'

const PROGRESS_IS_CSS_DRIVEN = typeof CSS !== 'undefined'
  && CSS.supports('animation-timeline: view()')
  && CSS.supports('timeline-scope: --article-read')

/** Line below the viewport top at which a heading counts as the current section. */
export const ACTIVE_HEADING_OFFSET = 120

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
 */
export function useArticleScroll(
  { contentRef, progressRef, tocRef, tocProgressRef }: ArticleScrollRefs,
  measureKey: unknown,
): string {
  const [activeId, setActiveId] = useState('')

  useEffect(() => {
    const content = contentRef.current
    if (!content) return

    const headingElements = Array.from(content.querySelectorAll<HTMLElement>('h2, h3'))
    let headingOffsets: Array<{ id: string; top: number }> = []
    let tocEntriesById = new Map<string, HTMLElement>()
    let contentStart = 0
    let contentEnd = 1
    let contentDistance = 1
    let frame = 0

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
            return headingId ? [[headingId, entry] as const] : []
          }),
      )
    }

    const render = () => {
      frame = 0
      const scrollY = window.scrollY
      // Browsers with scroll-driven animations move the bar themselves (index.css).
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

      setActiveId(current.id)

      const tocEntry = tocEntriesById.get(current.id)
      if (tocEntry && tocProgressRef.current) {
        const progressHeight = tocEntry.offsetTop + sectionProgress * tocEntry.offsetHeight
        tocProgressRef.current.style.clipPath = `inset(0 0 calc(100% - ${progressHeight}px) 0)`
      }
    }

    const scheduleRender = () => {
      if (frame === 0) frame = window.requestAnimationFrame(render)
    }
    const measureAndRender = () => {
      measure()
      scheduleRender()
    }

    measureAndRender()
    const resizeObserver = new ResizeObserver(measureAndRender)
    resizeObserver.observe(content)
    window.addEventListener('scroll', scheduleRender, { passive: true })
    window.addEventListener('resize', measureAndRender)

    return () => {
      resizeObserver.disconnect()
      window.removeEventListener('scroll', scheduleRender)
      window.removeEventListener('resize', measureAndRender)
      if (frame !== 0) window.cancelAnimationFrame(frame)
    }
  }, [contentRef, progressRef, tocRef, tocProgressRef, measureKey])

  return activeId
}
