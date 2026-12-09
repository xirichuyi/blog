import { useLayoutEffect } from 'react'
import { syncDocumentTheme } from '@/lib/document-theme'

export function useReaderAppearance(theme: 'paper' | 'night') {
  useLayoutEffect(() => {
    document.documentElement.setAttribute('data-reader-theme', theme)
    syncDocumentTheme()
  }, [theme])
  // Do not restore the blog between two reader theme changes.
  useLayoutEffect(() => () => {
    document.documentElement.removeAttribute('data-reader-theme')
    syncDocumentTheme()
  }, [])
}
