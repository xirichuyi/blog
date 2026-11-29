// Public, build-time HTML for all visitors, replaced by React after it starts.
// Keep route-specific output separate from the generic SPA shell.
import { readFile, mkdir, writeFile } from 'node:fs/promises'
const projects = JSON.parse(await readFile(new URL('../src/lib/projects.json', import.meta.url)))
const guides = JSON.parse(await readFile(new URL('../src/lib/tool-guides.json', import.meta.url)))
const shell = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8')
const site = 'https://blog.chuyi.uk'
const esc = s => s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const links = projects.map(p => `<li><h2><a href="${esc(p.internal || p.url)}">${esc(p.name)}</a></h2><p>${esc(p.description)}</p></li>`).join('\n')
const guideHtml = g => `<details><summary>${esc(g.heading)}</summary><ol>${g.steps.map(step => `<li>${esc(step)}</li>`).join('')}</ol>${g.questions.map(item=>`<section><h2>${esc(item.q)}</h2><p>${esc(item.a)}</p></section>`).join('')}</details><nav aria-label="相关工具">${g.related.map(link=>`<a href="${esc(link.href)}">${esc(link.label)}</a>`).join(' · ')}</nav>`
const pages = [
  ['/projects', '在线工具与自建项目', 'chuyi 的在线工具与自建项目：GitBook 转 EPUB、2FA 密钥与验证码、账单分析、订阅管理和 USDT 支付网关。', `<h1>在线工具与自建项目</h1><p>代码、工具与长期运行的服务。它们来自真实需要，也记录着不同阶段的兴趣。</p><ul>${links}</ul>`],
  ...projects.filter(p => ['/tools/gitbook2epub','/tools/2fa','/tools/quant'].includes(p.internal)).map(p => {const g=guides[p.internal];return [p.internal,g?.title || p.name,g?.description || p.description,`<h1>${esc(p.name)}</h1><p>${esc(g?.description || p.description)}</p>${g ? guideHtml(g) : '<a href="/projects">浏览全部在线工具与自建项目</a>'}`]}),
]
for (const [route,title,description,body] of pages) {
  const schema = route === '/projects' ? {'@context':'https://schema.org','@type':'CollectionPage',name:title,url:site+route,mainEntity:{'@type':'ItemList',itemListElement:projects.map((p,i)=>({'@type':'ListItem',position:i+1,name:p.name,url:p.internal?site+p.internal:p.url}))}} : {'@context':'https://schema.org','@type':guides[route]?'WebApplication':'WebPage',name:title,description,url:site+route,...(guides[route]?{applicationCategory:'UtilitiesApplication',operatingSystem:'Web'}:{})}
  const head = `<meta data-rh="true" name="description" content="${esc(description)}"><meta data-rh="true" name="robots" content="index,follow"><link data-rh="true" rel="canonical" href="${site+route}"><meta data-rh="true" property="og:title" content="${esc(title)}"><meta data-rh="true" property="og:description" content="${esc(description)}"><meta data-rh="true" property="og:url" content="${site+route}"><meta data-rh="true" property="og:type" content="website"><script data-rh="true" type="application/ld+json">${JSON.stringify(schema).replace(/</g,'\\u003c')}</script>`
  const html=shell.replace(/<title>.*?<\/title>/s,`<title data-rh="true">${esc(title)} · chuyi's blog</title>`).replace(/<meta name="description"[^>]*>/,'').replace('</head>',head+'</head>').replace('<div id="root"></div>',`<div id="root"><main style="max-width:48rem;margin:4rem auto;padding:0 1.5rem;font-family:system-ui;line-height:1.7"><nav><a href="/">chuyi's blog</a> · <a href="/articles">文章</a> · <a href="/projects">项目</a></nav>${body}</main></div>`)
  const file = new URL(`../dist/__seo${route}.html`,import.meta.url)
  await mkdir(new URL('.',file),{recursive:true}); await writeFile(file,html)
}
console.log(`Generated ${pages.length} public SEO documents`)
