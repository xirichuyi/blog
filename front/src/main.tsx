import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import { ThemeProvider } from '@/providers/theme'
import { SiteUIProvider } from '@/providers/site-ui'
import App from './App'
import { RouteScroll } from '@/components/RouteScroll'
import './index.css'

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
