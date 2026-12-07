// Explicit colors avoid WebKit's transient empty computed styles on route load.
// Blog colors match --background in index.css; reader colors match BookReader.css.
let pendingSurfaceRepaint = 0

function replaceMeta(name: string, content: string): boolean {
  const existing = Array.from(document.querySelectorAll<HTMLMetaElement>(`meta[name="${name}"]`))
  if (existing.length === 1 && existing[0].content === content) return false
  const next = document.createElement('meta')
  next.name = name
  next.content = content
  if (existing.length > 0) {
    existing[0].replaceWith(next)
    for (let i = 1; i < existing.length; i++) existing[i].remove()
  } else {
    document.head.append(next)
  }
  return true
}

function repaintStandaloneSurface(surface: HTMLElement) {
  surface.style.display = 'none'
  void surface.offsetHeight
  surface.style.display = ''
}

export function syncDocumentTheme() {
  const root = document.documentElement
  const reader = root.getAttribute('data-reader-theme')
  const dark = reader ? reader === 'night' : root.getAttribute('data-theme') === 'dark'
  const scheme = dark ? 'dark' : 'light'
  const color = reader ? (dark ? '#191c19' : '#fbfaf6') : (dark ? '#101412' : '#faf8f5')
  const previousColor = root.style.getPropertyValue('--document-background').trim()

  root.style.setProperty('--document-background', color)
  root.style.backgroundColor = color
  root.style.colorScheme = scheme
  if (document.body) {
    document.body.style.backgroundColor = color
    document.body.style.colorScheme = scheme
  }

  // Replacing the meta elements forces WebKit/iOS standalone PWAs to flush
  // cached status-bar chrome instead of ignoring in-place content mutations.
  const themeChanged = replaceMeta('theme-color', color)
  replaceMeta('color-scheme', scheme)

  const topSurface = document.getElementById('pwa-top-surface')
  if (topSurface) {
    topSurface.style.backgroundColor = color
    if (themeChanged || previousColor !== color) {
      repaintStandaloneSurface(topSurface)
      cancelAnimationFrame(pendingSurfaceRepaint)
      pendingSurfaceRepaint = requestAnimationFrame(() => {
        pendingSurfaceRepaint = 0
        repaintStandaloneSurface(topSurface)
      })
    }
  }
}
