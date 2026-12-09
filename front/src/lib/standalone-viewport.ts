import { useEffect } from 'react'

// iOS home-screen apps with a black-translucent status bar can report a layout
// viewport that is shorter than the screen by about the status-bar height, so a
// `position: fixed; inset: 0` reader stops short and leaves a blank strip at
// the bottom. In that case expose the real screen height as
// --app-viewport-height. Everywhere else (browser tabs, iPad split views,
// devices without the bug) the variable stays unset and CSS falls back to 100%.
const MAX_STATUS_BAR_GAP = 80

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

function screenHeightForOrientation() {
  const { width, height } = window.screen
  const portrait = window.matchMedia('(orientation: portrait)').matches
  return portrait ? Math.max(width, height) : Math.min(width, height)
}

function screenWidthForOrientation() {
  const { width, height } = window.screen
  const portrait = window.matchMedia('(orientation: portrait)').matches
  return portrait ? Math.min(width, height) : Math.max(width, height)
}

export function syncStandaloneViewportHeight() {
  const root = document.documentElement
  const screenHeight = screenHeightForOrientation()
  const gap = screenHeight - window.innerHeight
  const fullWidth = Math.abs(screenWidthForOrientation() - window.innerWidth) <= 1
  if (isStandalone() && fullWidth && gap > 0 && gap <= MAX_STATUS_BAR_GAP) {
    root.style.setProperty('--app-viewport-height', `${screenHeight}px`)
  } else {
    root.style.removeProperty('--app-viewport-height')
  }
}

export function useStandaloneViewportHeight() {
  useEffect(() => {
    syncStandaloneViewportHeight()
    window.addEventListener('resize', syncStandaloneViewportHeight)
    window.addEventListener('orientationchange', syncStandaloneViewportHeight)
    return () => {
      window.removeEventListener('resize', syncStandaloneViewportHeight)
      window.removeEventListener('orientationchange', syncStandaloneViewportHeight)
      document.documentElement.style.removeProperty('--app-viewport-height')
    }
  }, [])
}
