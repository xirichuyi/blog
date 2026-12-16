import { lazy, Suspense, useEffect, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { LazyMotion } from 'framer-motion'
import { Dock } from '@/components/layout/Dock'
import { RouteSEO } from '@/components/SEO'
import { useAdminAuth } from '@/providers/admin-auth'

const loadMotionFeatures = () => import('@/lib/motion-features').then((module) => module.default)
const OwnerToaster = lazy(() => import('@/components/owner/OwnerToaster'))

/** A failed Google sign-in comes back as ?auth_error=…; report it once and tidy the address. */
function useSignInError(): string | null {
  const location = useLocation()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const code = params.get('auth_error')
    if (!code) return
    setError(code)
    params.delete('auth_error')
    const search = params.toString()
    navigate({ pathname: location.pathname, search: search ? `?${search}` : '' }, { replace: true })
  }, [location.pathname, location.search, navigate])

  return error
}

export function Layout() {
  const { session } = useAdminAuth()
  const signInError = useSignInError()

  return (
    <LazyMotion features={loadMotionFeatures} strict>
      <div className="public-shell min-h-dvh pb-28">
        <div className="public-ambience" aria-hidden="true">
          <span className="public-ambience-sage" />
          <span className="public-ambience-amber" />
        </div>
        <RouteSEO />

        <main className="public-content">
          <Outlet />
        </main>

        <div className="site-chrome transition-opacity">
          <Dock />
        </div>

        {(session || signInError) && (
          <Suspense fallback={null}>
            <OwnerToaster authError={signInError} />
          </Suspense>
        )}
      </div>
    </LazyMotion>
  )
}
