import TurndownService from 'turndown'
import { gfm } from 'turndown-plugin-gfm'

/** Stands for a <br> until the output is tidied (a private-use character). */
const HARD_BREAK = '\uE000'

/**
 * Turns HTML copied from a web page (a linux.do / Discourse post, a blog, docs)
 * into Markdown at paste time. Stored content stays Markdown source; this only
 * decides what text the paste inserts.
 */

let service: TurndownService | null = null

function absolute(url: string | null, base: string | undefined): string {
  if (!url) return ''
  try { return new URL(url, base).href } catch { return url }
}

function createService(): TurndownService {
  const turndown = new TurndownService({
    headingStyle: 'atx',
    hr: '---',
    bulletListMarker: '-',
    codeBlockStyle: 'fenced',
    fence: '```',
    emDelimiter: '*',
    strongDelimiter: '**',
    linkStyle: 'inlined',
    // A line break (<br>) becomes a marker the trailing-space tidy below cannot
    // eat; it is written out as Markdown's hard break ("  \n") at the end.
    br: HARD_BREAK,
  })
  turndown.use(gfm)

  // Page furniture that has no place in an article.
  turndown.remove(['script', 'style', 'noscript', 'button', 'svg', 'iframe', 'form', 'input', 'select', 'textarea'] as Array<keyof HTMLElementTagNameMap>)

  // Turndown gives rules added later precedence: generic first, specific after.
  turndown.addRule('image', {
    filter: 'img',
    replacement: (_content, node) => {
      const image = node as HTMLImageElement
      const source = absolute(image.getAttribute('data-src') || image.getAttribute('src'), document.baseURI)
      if (!source || source.startsWith('data:')) return ''
      const alt = (image.getAttribute('alt') || '').replace(/[[\]]/g, '')
      return `![${alt}](<${source}>)`
    },
  })

  // Fenced code keeps its language: Discourse and most sites mark it as lang-x or language-x.
  turndown.addRule('fencedCodeWithLanguage', {
    filter: (node) => node.nodeName === 'PRE',
    replacement: (_content, node) => {
      const pre = node as HTMLElement
      const code = pre.querySelector('code') ?? pre
      const className = `${code.className} ${pre.className}`
      const language = /(?:lang|language)-([\w+#-]+)/.exec(className)?.[1] ?? ''
      const text = (code.textContent ?? '').replace(/\n$/, '')
      const fence = text.includes('```') ? '````' : '```'
      return `\n\n${fence}${language === 'auto' || language === 'plaintext' ? '' : language}\n${text}\n${fence}\n\n`
    },
  })

  // Emoji pictures become their characters or :name:, not image links.
  turndown.addRule('emoji', {
    filter: (node) => node.nodeName === 'IMG' && (node as HTMLElement).classList.contains('emoji'),
    replacement: (_content, node) => {
      const image = node as HTMLImageElement
      return image.getAttribute('alt') || image.getAttribute('title') || ''
    },
  })

  // Discourse wraps uploads in a lightbox link with a filename/size caption: keep only the image.
  turndown.addRule('lightbox', {
    filter: (node) => node.nodeName === 'A' && (node as HTMLElement).classList.contains('lightbox'),
    replacement: (_content, node) => {
      const link = node as HTMLAnchorElement
      const image = link.querySelector('img')
      if (!image) return ''
      const source = absolute(link.getAttribute('href') || image.getAttribute('src'), document.baseURI)
      const alt = (image.getAttribute('alt') || '').replace(/[[\]]/g, '')
      return `\n\n![${alt}](<${source}>)\n\n`
    },
  })

  // Link previews (oneboxes) collapse to the link they preview.
  turndown.addRule('onebox', {
    filter: (node) => node.nodeName === 'ASIDE' && (node as HTMLElement).classList.contains('onebox'),
    replacement: (_content, node) => {
      const aside = node as HTMLElement
      const url = aside.getAttribute('data-onebox-src') || aside.querySelector('a[href]')?.getAttribute('href') || ''
      const title = aside.querySelector('h3, h4')?.textContent?.trim() || url
      return url ? `\n\n[${title}](<${absolute(url, document.baseURI)}>)\n\n` : ''
    },
  })

  // Quoted replies: the quoted text as a block quote, without the avatar/title bar.
  turndown.addRule('discourseQuote', {
    filter: (node) => node.nodeName === 'ASIDE' && (node as HTMLElement).classList.contains('quote'),
    replacement: (_content, node) => {
      const body = (node as HTMLElement).querySelector('blockquote')
      const text = body ? turndown.turndown(body.innerHTML) : ''
      return text ? `\n\n${text.split('\n').map((line) => `> ${line}`.trimEnd()).join('\n')}\n\n` : ''
    },
  })

  // <details> keeps its summary and body as plain Markdown.
  turndown.addRule('details', {
    filter: (node) => node.nodeName === 'DETAILS',
    replacement: (content, node) => {
      const summary = (node as HTMLElement).querySelector('summary')?.textContent?.trim()
      return `\n\n${summary ? `**${summary}**\n\n` : ''}${content.trim()}\n\n`
    },
  })
  turndown.addRule('summary', { filter: (node) => node.nodeName === 'SUMMARY', replacement: () => '' })

  return turndown
}

/** Strip the pieces of a copied page that are layout, not writing. */
function clean(root: HTMLElement) {
  root.querySelectorAll([
    '.lightbox-wrapper .meta', // Discourse: "image.png 1920×1080 120 KB"
    'a.anchor', // heading permalink icons
    '.cooked-selection-barrier',
    '.post-menu-area',
    '.topic-meta-data',
    '.badge-wrapper',
    '.hashtag-icon-placeholder',
    '.codeblock-buttons',
    '[aria-hidden="true"]:not(img)',
    // Email: hidden preheaders and Outlook-only markup.
    '[style*="display:none" i]',
    '[style*="display: none" i]',
    '[style*="mso-hide:all" i]',
    'head',
    'title',
    'meta',
    'link',
  ].join(',')).forEach((element) => element.remove())
  // Outlook's <o:p> paragraphs and similar namespaced tags carry nothing.
  root.querySelectorAll('*').forEach((element) => {
    if (element.tagName.includes(':')) element.replaceWith(...Array.from(element.childNodes))
  })
  // Tracking pixels and images only the mail client can resolve.
  root.querySelectorAll('img').forEach((image) => {
    const source = image.getAttribute('src') || ''
    const width = Number(image.getAttribute('width') || 0)
    const height = Number(image.getAttribute('height') || 0)
    if (/^cid:/i.test(source) || (width > 0 && width <= 2) || (height > 0 && height <= 2)) image.remove()
  })
  // Line breaks inside code are real newlines.
  root.querySelectorAll('br').forEach((br) => {
    if (br.parentElement?.closest('pre')) br.replaceWith('\n')
  })
}

function wrapChildren(element: HTMLElement, tag: string) {
  const wrapper = element.ownerDocument.createElement(tag)
  wrapper.append(...Array.from(element.childNodes))
  element.append(wrapper)
}

/**
 * Mail and word processors mark emphasis with inline styles and <font>, and
 * quote with Gmail/Outlook classes: give them the elements Markdown knows.
 */
function semanticize(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>('span[style], font[style], div[style], p[style], td[style], a[style]').forEach((element) => {
    if (element.closest('pre, code')) return
    const style = (element.getAttribute('style') || '').toLowerCase()
    const inline = !/^(div|p|td)$/i.test(element.tagName)
    if (!element.textContent?.trim()) return
    if (inline && /font-family:[^;]*(mono|courier|consolas|menlo)/.test(style)) wrapChildren(element, 'code')
    if (/font-weight:\s*(bold|[6-9]00)/.test(style) && !element.closest('h1,h2,h3,h4,h5,h6,th,strong,b')) wrapChildren(element, 'strong')
    if (/font-style:\s*italic/.test(style) && !element.closest('em,i')) wrapChildren(element, 'em')
    if (/text-decoration[^;]*line-through/.test(style)) wrapChildren(element, 'del')
  })
  root.querySelectorAll('.gmail_quote, .gmail_quote_container, [type="cite"], #divRplyFwdMsg + div, .yahoo_quoted').forEach((element) => {
    if (element.tagName === 'BLOCKQUOTE') return
    const quote = element.ownerDocument.createElement('blockquote')
    quote.append(...Array.from(element.childNodes))
    element.replaceWith(quote)
  })
  root.querySelectorAll('font, center').forEach((element) => {
    const replacement = element.ownerDocument.createElement(element.tagName === 'CENTER' ? 'div' : 'span')
    replacement.append(...Array.from(element.childNodes))
    element.replaceWith(replacement)
  })
}

/**
 * A table that lays out an email or a page rather than holding data: no
 * header row, a single column, nested tables, presentation role, or cells
 * holding blocks. Those become their cells' content, in reading order.
 */
function isLayoutTable(table: HTMLTableElement): boolean {
  if (/presentation|none/i.test(table.getAttribute('role') || '')) return true
  if (table.querySelector('table')) return true
  const rows = Array.from(table.rows)
  if (rows.length === 0) return true
  const columns = Math.max(...rows.map((row) => row.cells.length))
  if (columns <= 1) return true
  const hasHeader = Boolean(table.querySelector('th, thead'))
  const blockCells = Array.from(table.querySelectorAll('td')).some((cell) => cell.querySelector('p, div, h1, h2, h3, h4, ul, ol, img, blockquote, pre'))
  if (blockCells) return true
  return !hasHeader && rows.length <= 1
}

function unwrapLayoutTables(root: HTMLElement) {
  // Innermost first, so an outer table sees its inner ones already unwrapped.
  const tables = Array.from(root.querySelectorAll('table')).reverse()
  for (const table of tables) {
    if (!isLayoutTable(table)) continue
    const fragment = root.ownerDocument.createDocumentFragment()
    for (const row of Array.from(table.rows)) {
      for (const cell of Array.from(row.cells)) {
        if (!cell.textContent?.trim() && !cell.querySelector('img')) continue
        const block = root.ownerDocument.createElement('div')
        block.append(...Array.from(cell.childNodes))
        fragment.append(block)
      }
    }
    table.replaceWith(fragment)
  }
}

/**
 * Whether the clipboard HTML carries structure worth converting. Copies from
 * code editors (VS Code, terminals) are styled spans in a pre-formatted box:
 * those paste as their plain text, untouched.
 */
function isStructured(root: HTMLElement): boolean {
  const codeEditorCopy = root.querySelector('div[style*="white-space: pre" i], div[style*="white-space:pre" i]')
    && !root.querySelector('p, h1, h2, h3, ul, ol, table, img, a[href]')
  if (codeEditorCopy) return false
  return Boolean(root.querySelector('h1,h2,h3,h4,h5,h6,p,ul,ol,pre,blockquote,table,img,hr,details,aside,a[href],b,strong,em,i,u,s,del,font,center,[style*="font-weight" i],[style*="font-style" i]'))
}

/** Plain text that is already Markdown: headings, fences, lists, links or emphasis. */
function looksLikeMarkdown(text: string): boolean {
  const signs = [
    /^#{1,6}\s+\S/m,
    /^```/m,
    /^\s*[-*+]\s+\S/m,
    /^\s*\d+\.\s+\S/m,
    /\[[^\]\n]+\]\([^)\s]+\)/,
    /\*\*[^*\n]+\*\*/,
    /^>\s/m,
    /^\|.+\|\s*$/m,
  ]
  return signs.filter((sign) => sign.test(text)).length >= 2
}

/**
 * The HTML is only a wrapper around text (one <pre>, or bare text blocks), as
 * a browser shows a raw .md file or Discourse's "raw" view.
 */
function isTextWrapper(root: HTMLElement): boolean {
  return !root.querySelector('h1,h2,h3,h4,h5,h6,ul,ol,table,img,blockquote,a[href],strong,b,em')
}

/** Markdown for pasted HTML, or null when the plain text paste is already right. */
export function htmlToMarkdown(html: string, sourceUrl?: string, plainText = ''): string | null {
  const parsed = new DOMParser().parseFromString(html, 'text/html')
  const root = parsed.body
  if (!root) return null
  // Copied Markdown source stays exactly as written.
  if (plainText && looksLikeMarkdown(plainText) && isTextWrapper(root)) return null
  if (!isStructured(root)) return null
  if (sourceUrl) {
    // Relative links and images resolve against the page they were copied from.
    root.querySelectorAll<HTMLElement>('[src],[href],[data-src]').forEach((element) => {
      for (const attribute of ['src', 'href', 'data-src']) {
        const value = element.getAttribute(attribute)
        if (value && !/^(?:[a-z]+:|#)/i.test(value)) element.setAttribute(attribute, absolute(value, sourceUrl))
      }
    })
  }
  clean(root)
  semanticize(root)
  unwrapLayoutTables(root)
  service ??= createService()
  // Tidy prose only; fenced code (odd-numbered parts) is left exactly as copied.
  const markdown = service.turndown(root.innerHTML)
    .split(/(^`{3,}[^\n]*\n[\s\S]*?^`{3,}$)/m)
    .map((part, index) => index % 2 ? part : part
      // Turndown pads list markers ("1.  ", "-   "); write them the usual way.
      .replace(/^(\s*)(\d+\.|-)[ ]{2,}/gm, '$1$2 ')
      // Emphasis split across styled runs: "**a****b**" reads as "**ab**".
      .replace(/\*\*\*\*/g, '')
      .replace(/ /g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/[ \t]+$/gm, '')
      // A break that ends a paragraph changes nothing; any other is kept.
      .replace(new RegExp(`${HARD_BREAK}+(?=\\n\\n|\\n?$)`, 'g'), '')
      .replace(new RegExp(`${HARD_BREAK}\\n`, 'g'), '  \n')
      .replace(new RegExp(HARD_BREAK, 'g'), ''))
    .join('')
    .trim()
  return markdown || null
}

/** Chrome puts the page address in the clipboard HTML as a <!--SourceURL:…--> comment on some platforms. */
export function clipboardSourceUrl(html: string): string | undefined {
  return /SourceURL:\s*(\S+)/.exec(html)?.[1]?.replace(/-->$/, '')
}
