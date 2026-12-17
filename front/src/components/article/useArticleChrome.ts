import { useEffect, useLayoutEffect, type RefObject } from 'react'
import { useNavigate } from 'react-router-dom'
import PhotoSwipeLightbox from 'photoswipe/lightbox'
import type { AdjacentArticles } from '@/services/api'

/** Keeps the fixed back button just outside the left edge of the article column. */
export function useBackDockPosition(mainRef: RefObject<HTMLElement>, dockRef: RefObject<HTMLElement>, layoutKey: unknown) {
  useLayoutEffect(() => {
    const main = mainRef.current
    const dock = dockRef.current
    if (!main || !dock) return

    const position = () => {
      dock.style.left = `${Math.max(12, main.getBoundingClientRect().left - 88)}px`
    }

    position()
    const resizeObserver = new ResizeObserver(position)
    resizeObserver.observe(main)
    window.addEventListener('resize', position)
    return () => {
      resizeObserver.disconnect()
      window.removeEventListener('resize', position)
    }
  }, [mainRef, dockRef, layoutKey])
}

/** Opens the cover in the same PhotoSwipe lightbox as images in the body. */
export function useCoverLightbox(coverRef: RefObject<HTMLElement>, src: string | undefined) {
  useEffect(() => {
    const cover = coverRef.current
    if (!cover || !src) return
    const lightbox = new PhotoSwipeLightbox({
      gallery: cover,
      children: 'a[data-zoomable="true"]',
      pswpModule: () => import('photoswipe'),
      bgOpacity: 1,
    })
    lightbox.on('openingAnimationStart', () => document.body.classList.add('pswp-open'))
    lightbox.on('closingAnimationEnd', () => document.body.classList.remove('pswp-open'))
    lightbox.init()
    return () => {
      document.body.classList.remove('pswp-open')
      lightbox.destroy()
    }
  }, [coverRef, src])
}

/**
 * On small screens the floating back button and the dock sit on top of the
 * text. Flag scrolling down so they can step aside, and clear the flag on the
 * first scroll up (styles in styles/site.css apply below the lg breakpoint).
 */
export function useReadingScrollDirection(resetKey: unknown) {
  useEffect(() => {
    const root = document.documentElement
    let lastY = window.scrollY
    let travelled = 0
    const onScroll = () => {
      const y = window.scrollY
      const delta = y - lastY
      lastY = y
      // A change of direction starts a new run, so jitter does not toggle.
      travelled = Math.sign(delta) === Math.sign(travelled) ? travelled + delta : delta
      const atEnd = window.innerHeight + y >= root.scrollHeight - 80
      if (y < 160 || atEnd || travelled < -12) root.removeAttribute('data-reading-scroll')
      else if (travelled > 24) root.setAttribute('data-reading-scroll', 'down')
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      root.removeAttribute('data-reading-scroll')
    }
  }, [resetKey])
}

/** J opens the older article, K the newer one. */
export function useAdjacentArticleKeys(adjacent: AdjacentArticles) {
  const navigate = useNavigate()
  const olderId = adjacent.older?.id
  const newerId = adjacent.newer?.id

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const key = event.key.toLowerCase()
      if (key === 'j' && olderId !== undefined) navigate(`/article/${olderId}`)
      if (key === 'k' && newerId !== undefined) navigate(`/article/${newerId}`)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [navigate, olderId, newerId])
}
