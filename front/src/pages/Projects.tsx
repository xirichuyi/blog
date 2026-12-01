import { HoverSurface } from '@/components/HoverSurface'
import { useState } from 'react'
import { Helmet } from 'react-helmet-async'
import { Link } from 'react-router-dom'
import { ExternalLink, ArrowRight } from 'lucide-react'
import { COMMON_LINKS, faviconUrl } from '@/lib/common-links'

import TOOLS from '@/lib/projects.json'

function WebsiteLogo({ name, href, lazy }: { name: string; href: string; lazy: boolean }) {
  const [failed, setFailed] = useState(false)
  const initials = name.slice(0, 2).toUpperCase()
  return (
    <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl border border-border/70 bg-background text-xs font-semibold text-muted-foreground">
      {failed ? initials : <img src={faviconUrl(href)} alt="" loading={lazy ? 'lazy' : 'eager'} className="size-6" onError={() => setFailed(true)} />}
    </span>
  )
}

export default function Projects() {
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
        <h2 className="mb-4 text-xs font-medium uppercase tracking-widest text-muted-foreground">自建项目</h2>
        <HoverSurface className="flex flex-col">
          {TOOLS.map((p) => {
            const href = p.internal || p.url
            const isInternal = Boolean(p.internal)
            const Wrapper: React.ElementType = !href ? 'div' : isInternal ? Link : 'a'
            const wp = !href ? {} : isInternal ? { to: p.internal! } : { href, target: '_blank', rel: 'noopener noreferrer' }
            return (
              <Wrapper key={p.name} {...wp} className="hover-list-item group block rounded-md px-3 py-3">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-[15px] font-medium text-foreground transition-colors group-hover:text-primary">{p.name}</span>
                  {p.tags?.map((t) => (
                    <span key={t} className="rounded bg-secondary px-1.5 py-0.5 text-[10px] tracking-wide text-muted-foreground">
                      {t}
                    </span>
                  ))}
                  {href &&
                    (isInternal ? (
                      <ArrowRight className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                    ) : (
                      <ExternalLink className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                    ))}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{p.description}</p>
              </Wrapper>
            )
          })}
        </HoverSurface>
      </section>

      <section className="mt-12">
        <h2 className="mb-4 text-xs font-medium uppercase tracking-widest text-muted-foreground">常用网址</h2>
        <HoverSurface className="grid gap-x-3 gap-y-1 sm:grid-cols-2" label="常用网址列表">
          {COMMON_LINKS.map((link, index) => {
            const Icon = link.icon
            return (
              <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer" className="hover-list-item group flex min-w-0 items-center gap-3 rounded-md px-3 py-3">
                <WebsiteLogo name={link.name} href={link.href} lazy={index > 5} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <strong className="truncate text-sm font-medium text-foreground transition-colors group-hover:text-primary">{link.name}</strong>
                    <Icon className="size-3 shrink-0 text-muted-foreground/70" aria-hidden="true" />
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">{link.description}</span>
                  <span className="mt-1 block truncate font-mono text-[10px] text-muted-foreground/70">{new URL(link.href, window.location.origin).hostname}</span>
                </span>
                <ExternalLink className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
              </a>
            )
          })}
        </HoverSurface>
      </section>
    </div>
  )
}
