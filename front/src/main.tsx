import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import { ThemeProvider } from '@/providers/theme'
import { SiteUIProvider } from '@/providers/site-ui'
import App from './App'
import { RouteScroll } from '@/components/RouteScroll'
import './index.css'

// Fonts must never block the first paint: their stylesheet (some 60 KB of
// @font-face rules for the Chinese slices) loads on its own, and text shows in
// system fonts until the files arrive.
void import('./fonts')

createRoot(document.getElementById('root')!).render(
  <HelmetProvider>
    <ThemeProvider>
      <BrowserRouter>
        <RouteScroll />
        <SiteUIProvider>
          <App />
        </SiteUIProvider>
      </BrowserRouter>
    </ThemeProvider>
  </HelmetProvider>
)
