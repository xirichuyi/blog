import { Helmet } from 'react-helmet-async'
import { Link } from 'react-router-dom'
import guides from '@/lib/tool-guides.json'

export default function ToolGuide({ route }: { route: keyof typeof guides }) {
  const guide = guides[route]
  const url = `https://blog.chuyi.uk${route}`
  return <>
    <Helmet>
      <title>{guide.title} · chuyi's blog</title>
      <meta name="description" content={guide.description} />
      <link rel="canonical" href={url} />
      <meta property="og:title" content={guide.title} />
      <meta property="og:description" content={guide.description} />
      <meta property="og:url" content={url} />
      <script type="application/ld+json">{JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebApplication', name: guide.title, description: guide.description, url, applicationCategory: 'UtilitiesApplication', operatingSystem: 'Web' }).replace(/</g, '\\u003c')}</script>
    </Helmet>
    <details className="mt-8 border-t border-border/60 pt-5 text-sm leading-7 text-muted-foreground">
      <summary className="cursor-pointer font-medium text-foreground">{guide.heading}</summary>
      <ol className="mt-4 list-decimal space-y-2 pl-5">{guide.steps.map(step => <li key={step}>{step}</li>)}</ol>
      {guide.questions.map(item => <section className="mt-5" key={item.q}>
        <h2 className="font-medium text-foreground">{item.q}</h2><p>{item.a}</p>
      </section>)}
    </details>
    <nav aria-label="相关工具" className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
      {guide.related.map(link => <Link className="underline underline-offset-4 hover:text-foreground" key={link.href} to={link.href}>{link.label}</Link>)}
    </nav>
  </>
}
