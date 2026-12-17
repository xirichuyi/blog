import { lazy, Suspense, useState } from 'react'
import { useSiteUI } from '@/providers/site-ui'

// The panel, its search engine and the index arrive on first use only.
const SearchPalette = lazy(() => import('./SearchPalette'))

/** Mounts the site search once it is first opened (⌘K / Ctrl+K, or the Dock). */
export function SiteSearch() {
  const { searchOpen, setSearchOpen } = useSiteUI()
  const [mounted, setMounted] = useState(false)
  if (searchOpen && !mounted) setMounted(true)
  if (!mounted) return null
  return (
    <Suspense fallback={null}>
      <SearchPalette open={searchOpen} onOpenChange={setSearchOpen} />
    </Suspense>
  )
}
