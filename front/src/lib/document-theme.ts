// Explicit colors avoid WebKit's transient empty computed styles on route load.
// Blog colors match --background in index.css; reader colors match BookReader.css.
export function syncDocumentTheme() {
  const root = document.documentElement
  const reader = root.getAttribute('data-reader-theme')
  const dark = reader ? reader === 'night' : root.getAttribute('data-theme') === 'dark'
  const color = reader ? (dark ? '#191c19' : '#fbfaf6') : (dark ? '#101412' : '#faf8f5')
  const scheme = dark ? 'dark' : 'light'
  root.dataset.surface = scheme
  root.style.setProperty('--document-background', color)
  root.style.backgroundColor = color
  root.style.colorScheme = scheme
  if (document.body) {
    document.body.style.backgroundColor = color
    document.body.style.colorScheme = scheme
  }
  const topSurface = document.getElementById('pwa-top-surface')
  if (topSurface) topSurface.style.backgroundColor = color
  // Mutate the existing meta tag in place; removing/replacing it detaches
  // WebKit's standalone PWA status-bar observer.
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (meta) meta.content = color
}
