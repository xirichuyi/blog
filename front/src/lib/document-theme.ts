// Explicit colors avoid WebKit's transient empty computed styles on route load.
// Blog colors match --background in styles/theme.css; reader colors match BookReader.css.
// iOS 26+ installed web apps (and Safari's bars) take their colour from an
// opaque fixed element at that edge of the page, and only sample it again when
// such an element is added or removed: changing colours or theme-color is not
// enough. Briefly add a 16px strip in the new colour at each edge to trigger
// a new sample. (Taken from open-webui#36024/#36026, verified on iOS 27.2.)
function resampleSystemBars(color: string) {
  if (!document.body) return
  for (const edge of ['top', 'bottom']) {
    const strip = document.createElement('div')
    strip.setAttribute('aria-hidden', 'true')
    strip.style.cssText = `position: fixed; ${edge}: 0; left: 0; right: 0; height: 16px; z-index: 2147483647; pointer-events: none; background: ${color};`
    document.body.appendChild(strip)
    requestAnimationFrame(() => requestAnimationFrame(() => strip.remove()))
  }
}

export function syncDocumentTheme() {
  const root = document.documentElement
  const reader = root.getAttribute('data-reader-theme')
  const dark = reader ? reader === 'night' : root.getAttribute('data-theme') === 'dark'
  const color = reader ? (dark ? '#191c19' : '#fbfaf6') : (dark ? '#101412' : '#faf8f5')
  const scheme = dark ? 'dark' : 'light'
  const previousColor = root.style.getPropertyValue('--document-background').trim()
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
  if (previousColor && previousColor !== color) resampleSystemBars(color)
}
