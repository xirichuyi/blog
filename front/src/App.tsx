import { lazy, Suspense } from 'react'
import { Navigate, Routes, Route } from 'react-router-dom'
import { Layout } from '@/components/layout/Layout'
import { AdminAuthProvider } from '@/providers/admin-auth'
import { SiteSearch } from '@/components/search/SiteSearch'

const Home = lazy(() => import('@/pages/Home'))
const Articles = lazy(() => import('@/pages/Articles'))
const ArticleDetail = lazy(() => import('@/pages/ArticleDetail'))
const Projects = lazy(() => import('@/pages/Projects'))
const Gitbook2Epub = lazy(() => import('@/pages/tools/Gitbook2Epub'))
const Mailbox = lazy(() => import('@/pages/tools/Mailbox'))
const Quant = lazy(() => import('@/pages/tools/Quant'))
const TwoFactor = lazy(() => import('@/pages/tools/TwoFactor'))
const About = lazy(() => import('@/pages/About'))
const Books = lazy(() => import('@/pages/Books'))
const BookReader = lazy(() => import('@/pages/BookReader'))
const Changelog = lazy(() => import('@/pages/Changelog'))
const NotFound = lazy(() => import('@/pages/NotFound'))
export default function App() {
  return (
    <AdminAuthProvider>
    <SiteSearch />
    <Suspense
      fallback={
        <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted-foreground">
          Loading…
        </div>
      }
    >
      <Routes>
        {/* The old admin is gone: editing happens in place once the owner signs in. */}
        <Route path="/admin/*" element={<Navigate to="/" replace />} />

        {/* The full-screen reader owns its controls; the public Dock must not overlay them. */}
        <Route path="/books/:id/read" element={<BookReader />} />

        {/* Public */}
        <Route element={<Layout />}>
          <Route path="/" element={<Home />} />
          <Route path="/articles" element={<Articles />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/tools/gitbook2epub" element={<Gitbook2Epub />} />
          <Route path="/tools/mailbox" element={<Mailbox />} />
          <Route path="/tools/quant" element={<Quant />} />
          <Route path="/tools/2fa" element={<TwoFactor />} />
          <Route path="/article/:id" element={<ArticleDetail />} />
          <Route path="/about" element={<About />} />
          {/* The guestbook is now a section of the home page. */}
          <Route path="/guestbook" element={<Navigate to="/#guestbook" replace />} />
          <Route path="/books" element={<Books />} />
          <Route path="/changelog" element={<Changelog />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
    </AdminAuthProvider>
  )
}
