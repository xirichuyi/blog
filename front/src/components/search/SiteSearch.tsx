import { lazy, Suspense, useEffect, useState } from 'react'
import { useSiteUI } from '@/providers/site-ui'
import { useAdminAuth } from '@/providers/admin-auth'

const loadPalette = () => import('./SearchPalette')
const SearchPalette = lazy(loadPalette)

/** Whether the visitor asked to save data, or is on a slow connection. */
function sparingConnection(): boolean {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
  return Boolean(connection?.saveData) || /(^|-)2g$/.test(connection?.effectiveType ?? '')
}

/**
 * Mounts the site search once it is first opened (⌘K / Ctrl+K, or the Dock),
 * or once its code has been fetched ahead.
 * Its code and index are fetched ahead, a few seconds after the page has
 * loaded (its own data first) and once the browser is idle, so the first
 * search opens at once; not on a connection that should be spared.
 */
export function SiteSearch() {
  const { searchOpen, setSearchOpen } = useSiteUI()
  const { session, loading } = useAdminAuth()
  const [mounted, setMounted] = useState(false)
  if (searchOpen && !mounted) setMounted(true)

  useEffect(() => {
    if (loading || sparingConnection()) return
    const owner = Boolean(session)
    // Safari has no requestIdleCallback.
    const hasIdle = typeof window.requestIdleCallback === 'function'
    let idle = 0
    let delay = 0
    const prefetch = () => {
      const run = () => {
        // Mounted (closed) once its code is here, so a tap opens it in that
        // same tap, the field focused: iOS shows the keyboard only then.
        void loadPalette().then(() => setMounted(true), () => {})
        void import('@/lib/search').then(({ loadSearchIndex }) => loadSearchIndex(owner)).catch(() => {})
      }
      delay = window.setTimeout(() => {
        idle = hasIdle ? window.requestIdleCallback(run, { timeout: 5000 }) : window.setTimeout(run, 0)
      }, 3000)
    }
    if (document.readyState === 'complete') prefetch()
    else window.addEventListener('load', prefetch, { once: true })
    return () => {
      window.removeEventListener('load', prefetch)
      window.clearTimeout(delay)
      if (hasIdle) window.cancelIdleCallback(idle)
      else window.clearTimeout(idle)
    }
  }, [loading, session])

  if (!mounted) return null
  return (
    <Suspense fallback={null}>
      <SearchPalette open={searchOpen} onOpenChange={setSearchOpen} />
    </Suspense>
  )
}
