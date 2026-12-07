import { readPreference, writePreference } from '@/lib/browser-storage'
import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react'
import { syncDocumentTheme } from '@/lib/document-theme'

type Theme = 'light' | 'dark'
const preferenceKey = 'theme-preference'

const ThemeContext = createContext<{ theme: Theme; toggle: () => void }>({
  theme: 'light', toggle: () => {},
})

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() =>
    readPreference(preferenceKey) === 'dark' ? 'dark' : 'light',
  )

  useLayoutEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    syncDocumentTheme()
  }, [theme])

  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    writePreference(preferenceKey, next)
    setTheme(next)
  }

  return <ThemeContext.Provider value={{ theme, toggle }}>{children}</ThemeContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useTheme = () => useContext(ThemeContext)
