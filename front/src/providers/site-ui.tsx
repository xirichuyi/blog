import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

interface SiteUI {
  zen: boolean
  toggleZen: () => void
  exitZen: () => void
  /** The site search, opened with ⌘K / Ctrl+K or the Dock on phones. */
  searchOpen: boolean
  setSearchOpen: (open: boolean) => void
}

const SiteUIContext = createContext<SiteUI | null>(null)

export function SiteUIProvider({ children }: { children: ReactNode }) {
  const [zen, setZen] = useState(false)
  const toggleZen = useCallback(() => setZen((value) => !value), [])
  const exitZen = useCallback(() => setZen(false), [])
  const [searchOpen, setSearchOpen] = useState(false)

  useEffect(() => {
    document.documentElement.toggleAttribute('data-zen', zen)
    return () => document.documentElement.removeAttribute('data-zen')
  }, [zen])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setZen(false)
      }
      // ⌘K on a Mac, Ctrl+K elsewhere; a focused editor that handles it keeps it.
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k' && !event.defaultPrevented) {
        event.preventDefault()
        setSearchOpen((open) => !open)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const value = useMemo<SiteUI>(
    () => ({
      zen,
      toggleZen,
      exitZen,
      searchOpen,
      setSearchOpen,
    }),
    [exitZen, searchOpen, toggleZen, zen],
  )

  return <SiteUIContext.Provider value={value}>{children}</SiteUIContext.Provider>
}

export function useSiteUI(): SiteUI {
  const value = useContext(SiteUIContext)
  if (!value) throw new Error('useSiteUI must be used inside SiteUIProvider')
  return value
}
