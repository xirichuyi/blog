import { readPreference, writePreference } from '@/lib/browser-storage'
import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react'
import { syncDocumentTheme } from '@/lib/document-theme'

type Theme = 'light' | 'dark'
type Preference = Theme | 'system'
const preferenceKey = 'theme-preference'

const ThemeContext = createContext<{ theme: Theme; preference: Preference; toggle: () => void; followSystem: () => void }>({
  theme: 'light', preference: 'system', toggle: () => {}, followSystem: () => {},
})

export function ThemeProvider({ children }: { children: ReactNode }) {
  // The old `theme` key was written automatically, so it cannot distinguish a
  // deliberate override from the old hard-coded light default. Start in auto.
  const [preference, setPreference] = useState<Preference>(() => {
    const saved = readPreference(preferenceKey)
    return saved === 'light' || saved === 'dark' ? saved : 'system'
  })
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)
  const theme: Theme = preference === 'system' ? (systemDark ? 'dark' : 'light') : preference

  useLayoutEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const sync = () => setSystemDark(media.matches)
    sync()
    media.addEventListener('change', sync)
    window.addEventListener('pageshow', sync)
    document.addEventListener('visibilitychange', sync)
    return () => {
      media.removeEventListener('change', sync)
      window.removeEventListener('pageshow', sync)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [])

  useLayoutEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    syncDocumentTheme()
  }, [theme])

  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    writePreference(preferenceKey, next)
    setPreference(next)
  }

  const followSystem = () => {
    writePreference(preferenceKey, 'system')
    setSystemDark(window.matchMedia('(prefers-color-scheme: dark)').matches)
    setPreference('system')
  }

  return <ThemeContext.Provider value={{ theme, preference, toggle, followSystem }}>{children}</ThemeContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useTheme = () => useContext(ThemeContext)
