import { HoverSurface } from '@/components/HoverSurface'
import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { Helmet } from 'react-helmet-async'
import { Link } from 'react-router-dom'
import { ExternalLink, ArrowRight, ArrowDown, ArrowUp, Pencil, Plus } from 'lucide-react'
import { listProjects, type Project, type ProjectSection } from '@/services/api'
import { updateProject } from '@/services/admin'
import { useAdminAuth } from '@/providers/admin-auth'

// The build-time snapshot: shown at once, and kept if the API cannot be reached.
import SNAPSHOT from '@/lib/projects.json'

const ProjectEditDialog = lazy(() => import('@/components/owner/ProjectEditDialog'))

const INITIAL: Project[] = SNAPSHOT.map((p, index) => ({
  id: -(index + 1),
  name: p.name,
  description: p.description,
  url: ('internal' in p && p.internal) || ('url' in p && p.url) || '',
  tags: p.tags ?? [],
  section: 'project',
  sort_order: index,
}))

/** The list last fetched, so a return to the page (Back) renders it whole at once. */
let lastFetched: Project[] | null = null

function faviconUrl(href: string): string {
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(new URL(href).hostname)}&sz=64`
}

function hostname(href: string): string {
  try {
    return new URL(href).hostname
  } catch {
    return href
  }
}

function WebsiteLogo({ name, href, lazy }: { name: string; href: string; lazy: boolean }) {
  const [failed, setFailed] = useState(false)
  const initials = name.slice(0, 2).toUpperCase()
  return (
    <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl border border-border/70 bg-background text-xs font-semibold text-muted-foreground">
      {failed || !/^https?:\/\//.test(href) ? initials : <img src={faviconUrl(href)} alt="" loading={lazy ? 'lazy' : 'eager'} className="size-6" onError={() => setFailed(true)} />}
    </span>
  )
}

export default function Projects() {
  const [projects, setProjects] = useState<Project[]>(() => lastFetched ?? INITIAL)
  const { session } = useAdminAuth()
  const owner = Boolean(session)
  const [editMode, setEditMode] = useState(false)
  const [editing, setEditing] = useState<{ entry: Project | 'new'; section: ProjectSection } | null>(null)
  const [moving, setMoving] = useState(false)

  const load = useCallback(async () => {
    try {
      lastFetched = await listProjects()
      setProjects(lastFetched)
    } catch {
      /* Keep what is on screen. */
    }
  }, [])
  useEffect(() => { void load() }, [load])

  const own = projects.filter((p) => p.section === 'project')
  const links = projects.filter((p) => p.section === 'link')

  /** Swap an entry with its neighbour in its section's order. */
  const move = async (list: Project[], index: number, offset: -1 | 1) => {
    const a = list[index]
    const b = list[index + offset]
    if (!a || !b || moving) return
    setMoving(true)
    try {
      await Promise.all([
        updateProject(a.id, { sort_order: b.sort_order }),
        updateProject(b.id, { sort_order: a.sort_order }),
      ])
      await load()
    } finally {
      setMoving(false)
    }
  }

  const editable = owner && editMode

  const moveButtons = (list: Project[], index: number, name: string) => (
    <span className="absolute right-2 top-2 flex gap-0.5">
      <button type="button" className="owner-text-action rounded p-1" disabled={index === 0 || moving} onClick={() => void move(list, index, -1)} aria-label={`上移 ${name}`}>
        <ArrowUp className="size-3.5" />
      </button>
      <button type="button" className="owner-text-action rounded p-1" disabled={index === list.length - 1 || moving} onClick={() => void move(list, index, 1)} aria-label={`下移 ${name}`}>
        <ArrowDown className="size-3.5" />
      </button>
    </span>
  )

  const addButton = (section: ProjectSection) => editable && (
    <button type="button" className="owner-text-action" onClick={() => setEditing({ entry: 'new', section })}>
      <Plus className="size-3.5" /> 添加
    </button>
  )

  return (
    <div className="mx-auto max-w-2xl px-6 py-16 sm:py-24">
      <Helmet>
        <title>在线工具与自建项目 · chuyi's blog</title>
        <meta name="description" content="chuyi 的在线工具与自建项目：GitBook 转 EPUB、2FA 密钥与验证码、账单分析、订阅管理和 USDT 支付网关。" />
        <link rel="canonical" href="https://blog.chuyi.uk/projects" />
      </Helmet>

      <header className="public-page-head">
        <p className="literary-kicker">PROJECTS · 造物</p>
        <h1>在线工具与自建项目</h1>
        <p>代码、工具与长期运行的服务。它们来自真实需要，也记录着不同阶段的兴趣。</p>
      </header>

      {/* Self-built projects */}
      <section>
        <div className="mb-4 flex items-baseline justify-between gap-4">
          <h2 className="text-xs font-medium uppercase tracking-widest text-muted-foreground">自建项目</h2>
          {owner && (
            <div className="flex gap-4">
              {addButton('project')}
              <button type="button" className="owner-text-action" aria-pressed={editMode} onClick={() => setEditMode((on) => !on)}>
                <Pencil className="size-3.5" /> {editMode ? '完成' : '编辑'}
              </button>
            </div>
          )}
        </div>
        <HoverSurface className="flex flex-col">
          {own.map((p, index) => {
            const href = p.url
            const isInternal = href.startsWith('/')
            const Wrapper: React.ElementType = editable ? 'button' : !href ? 'div' : isInternal ? Link : 'a'
            const wp = editable
              ? { type: 'button', onClick: () => setEditing({ entry: p, section: 'project' }), 'aria-label': `编辑 ${p.name}` }
              : !href ? {} : isInternal ? { to: href } : { href, target: '_blank', rel: 'noopener noreferrer' }
            return (
              <div key={p.id} className="relative">
              <Wrapper {...wp} className="hover-list-item group block w-full rounded-md px-3 py-3 text-left">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-[15px] font-medium text-foreground transition-colors group-hover:text-primary">{p.name}</span>
                  {p.tags?.map((t) => (
                    <span key={t} className="rounded bg-secondary px-1.5 py-0.5 text-[10px] tracking-wide text-muted-foreground">
                      {t}
                    </span>
                  ))}
                  {editable ? (
                    <Pencil className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                  ) : href &&
                    (isInternal ? (
                      <ArrowRight className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                    ) : (
                      <ExternalLink className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                    ))}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{p.description}</p>
              </Wrapper>
              {editable && moveButtons(own, index, p.name)}
              </div>
            )
          })}
        </HoverSurface>
      </section>

      {owner && (
        <Suspense fallback={null}>
          <ProjectEditDialog project={editing?.entry ?? null} section={editing?.section ?? 'project'} onClose={() => setEditing(null)} onChanged={load} />
        </Suspense>
      )}

      {(links.length > 0 || editable) && (
        <section className="mt-12">
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <h2 className="text-xs font-medium uppercase tracking-widest text-muted-foreground">常用网址</h2>
            {addButton('link')}
          </div>
          <HoverSurface className="grid gap-x-3 gap-y-1 sm:grid-cols-2" label="常用网址列表">
            {links.map((link, index) => {
              const Wrapper: React.ElementType = editable ? 'button' : 'a'
              const wp: Record<string, unknown> = editable
                ? { type: 'button', onClick: () => setEditing({ entry: link, section: 'link' }), 'aria-label': `编辑 ${link.name}` }
                : { href: link.url, target: '_blank', rel: 'noopener noreferrer' }
              return (
                <div key={link.id} className="relative min-w-0">
                  <Wrapper {...wp} className="hover-list-item group flex w-full min-w-0 items-center gap-3 rounded-md px-3 py-3 text-left">
                    <WebsiteLogo name={link.name} href={link.url} lazy={index > 5} />
                    <span className="min-w-0 flex-1">
                      <strong className="block truncate text-sm font-medium text-foreground transition-colors group-hover:text-primary">{link.name}</strong>
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground">{link.description}</span>
                      <span className="mt-1 block truncate font-mono text-[10px] text-muted-foreground/70">{hostname(link.url)}</span>
                    </span>
                    {editable
                      ? <Pencil className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
                      : <ExternalLink className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />}
                  </Wrapper>
                  {editable && moveButtons(links, index, link.name)}
                </div>
              )
            })}
          </HoverSurface>
        </section>
      )}
    </div>
  )
}
