import { Outlet } from 'react-router-dom'
import { LazyMotion } from 'framer-motion'
import { Dock } from '@/components/layout/Dock'
import { RouteSEO } from '@/components/SEO'

const loadMotionFeatures = () => import('@/lib/motion-features').then((module) => module.default)

export function Layout() {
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
      </div>
    </LazyMotion>
  )
}
