// Markdown as the plain text a reader sees. One implementation serves the
// search index, excerpts, descriptions and reading time.

export interface MarkdownTextOptions {
  /** Keep the contents of fenced code blocks (the search finds them); summaries drop them. */
  code?: boolean
  /** Keep bare addresses; they read badly in a summary. */
  urls?: boolean
}

export function markdownToText(markdown: string, { code = true, urls = true }: MarkdownTextOptions = {}): string {
  if (!markdown) return ''
  const text = markdown
    // Media directives carry addresses, not words; a gallery keeps its captions.
    .replace(/:::video(?:\s+\{[^}\r\n]*\})?\s*:::/gi, ' ')
    .replace(/^:::[^\n]*$/gm, ' ')
    .replace(code ? /^(`{3,}|~{3,})[^\n]*$/gm : /^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1[ \t]*$/gm, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, '')
    // The rule under a table's head, then the bars between its cells.
    .replace(/^[\t |:-]*-{3,}[\t |:-]*$/gm, ' ')
    .replace(/\|/g, ' ')
    .replace(/[*~`]+/g, '')
    // Underscores that mark emphasis go; those inside a name (snake_case) stay.
    .replace(/(^|[^\p{L}\p{N}_])_+(?=\S)/gmu, '$1')
    .replace(/_+(?=$|[^\p{L}\p{N}_])/gmu, '')
  return (urls ? text : text.replace(/https?:\/\/\S+/g, ''))
    .replace(/\s+/g, ' ')
    .trim()
}

/** A summary of at most `maxLength` characters: no code blocks, no bare addresses. */
export function stripMarkdown(markdown: string, maxLength = 140): string {
  const text = markdownToText(markdown, { code: false, urls: false })
  return text.length > maxLength ? `${text.slice(0, maxLength).trimEnd()}…` : text
}
