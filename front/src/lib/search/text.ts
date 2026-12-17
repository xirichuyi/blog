// Text handling shared by the search index and its results. Chinese has no
// spaces between words, so CJK runs are cut into overlapping pairs of
// characters (bigrams), the usual dictionary-free approach: "搜索引擎" becomes
// 搜索 · 索引 · 引擎, and any two-character word in it can be found. Other
// scripts split on letters and digits. Index and query go through the same
// function.

const CJK_CHAR = /[぀-ヿ㐀-䶿一-鿿豈-﫿가-힯]/
const CJK_RUNS = /[぀-ヿ㐀-䶿一-鿿豈-﫿가-힯]+|[^぀-ヿ㐀-䶿一-鿿豈-﫿가-힯]+/g
const WORDS = /[\p{L}\p{N}]+/gu

/** Folds width and case, so "ＡＩ" finds "ai". */
export function normalize(text: string): string {
  return text.normalize('NFKC').toLowerCase()
}

/**
 * normalize(), one character at a time and keeping the length: positions in
 * the result are positions in `text`, for highlighting and excerpts. A
 * character that would grow ("…" to "...") stays as it is.
 */
function fold(text: string): string {
  let folded = ''
  for (const char of text) {
    const one = normalize(char)
    folded += one.length === char.length ? one : char
  }
  return folded
}

export function isCjk(text: string): boolean {
  return CJK_CHAR.test(text)
}

export function tokenize(text: string): string[] {
  const tokens: string[] = []
  for (const word of normalize(text).match(WORDS) ?? []) {
    for (const run of word.match(CJK_RUNS) ?? []) {
      if (!isCjk(run)) tokens.push(run)
      else if (run.length === 1) tokens.push(run)
      else for (let i = 0; i < run.length - 1; i++) tokens.push(run.slice(i, i + 2))
    }
  }
  return tokens
}

/** The words of a query to look for in a result's text, longest first. */
export function needles(query: string): string[] {
  const words = (normalize(query).match(WORDS) ?? []).flatMap((word) => word.match(CJK_RUNS) ?? [])
  // A Chinese run matches whole when it can; its pairs catch the rest.
  const all = new Set([...words, ...words.filter(isCjk).flatMap((run) => tokenize(run))])
  return [...all].filter(Boolean).sort((a, b) => b.length - a.length)
}

/** Markdown as plain text: what a reader sees, for indexing and excerpts. */
export function markdownToText(markdown: string): string {
  return markdown
    .replace(/^(`{3,}|~{3,})[^\n]*$/gm, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, '')
    .replace(/[*_~`|]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export interface Segment {
  text: string
  match: boolean
}

/** Splits `text` into plain and matching runs, for highlighting. */
export function highlight(text: string, words: string[]): Segment[] {
  if (!words.length || !text) return [{ text, match: false }]
  const lower = fold(text)
  const marks = new Array<boolean>(text.length).fill(false)
  for (const word of words) {
    for (let at = lower.indexOf(word); at !== -1; at = lower.indexOf(word, at + word.length)) {
      marks.fill(true, at, at + word.length)
    }
  }
  const segments: Segment[] = []
  for (let i = 0; i < text.length; i++) {
    const last = segments.at(-1)
    if (last && last.match === marks[i]) last.text += text[i]
    else segments.push({ text: text[i], match: marks[i] })
  }
  return segments
}

/** A short passage of `text` around the first match, or its opening. */
export function excerpt(text: string, words: string[], length = 96): string {
  const lower = fold(text)
  const at = words.reduce((first, word) => {
    const found = lower.indexOf(word)
    return found !== -1 && (first === -1 || found < first) ? found : first
  }, -1)
  if (at <= 24) return text.length > length ? `${text.slice(0, length)}…` : text
  const start = at - 24
  const end = Math.min(text.length, start + length)
  return `…${text.slice(start, end)}${end < text.length ? '…' : ''}`
}
