import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { Pencil } from 'lucide-react'
import { useAdminAuth } from '@/providers/admin-auth'
import { Helmet } from 'react-helmet-async'
import { getAbout, type About as AboutData } from '@/services/api'
import { Markdown } from '@/components/Markdown'
import { PageLoading } from '@/components/PageLoading'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'

const AboutEditDialog = lazy(() => import('@/components/owner/AboutEditDialog'))

export default function About() {
  const [data, setData] = useState<AboutData | null>(null)
  const [error, setError] = useState<string | null>(null)

  const { session } = useAdminAuth()
  const [editOpen, setEditOpen] = useState(false)

  const load = useCallback(() => {
    getAbout()
      .then(setData)
      .catch((e) => setError(String(e)))
  }, [])
  useEffect(load, [load])

  if (error) {
    return <div className="container py-24 text-center text-sm text-destructive">Failed to load: {error}</div>
  }
  if (!data) {
    return <PageLoading />
  }

  return (
    <div className="container max-w-2xl px-6 py-16 sm:py-24">
      <Helmet>
        <title>About · chuyi's blog</title>
      </Helmet>

      <p className="literary-kicker mb-7">ABOUT · 关于</p>
      <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center">
        <Avatar className="size-20 border border-border">
          {data.photoUrl && <AvatarImage src={data.photoUrl} alt={data.title} />}
          <AvatarFallback className="text-2xl">{data.title?.[0] ?? 'C'}</AvatarFallback>
        </Avatar>
        <div>
          <h1 className="literary-title text-3xl">{data.title}</h1>
          <p className="mt-2 text-lg text-muted-foreground">{data.subtitle}</p>
          {session && (
            <button type="button" className="owner-text-action mt-3" onClick={() => setEditOpen(true)}>
              <Pencil className="size-3.5" /> 编辑
            </button>
          )}
        </div>
      </div>

      {session && (
        <Suspense fallback={null}>
          <AboutEditDialog open={editOpen} onOpenChange={setEditOpen} onSaved={load} />
        </Suspense>
      )}

      {data.content && (
        <div className="mt-10">
          <Markdown content={data.content} />
        </div>
      )}
    </div>
  )
}
