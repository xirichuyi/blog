// Text handling shared by the search index and its results. Chinese has no
// spaces between words, so CJK runs are cut into overlapping pairs of
// characters (bigrams), the usual dictionary-free approach: "搜索引擎" becomes
// 搜索 · 索引 · 引擎, and any two-character word in it can be found. Other
// scripts split on letters and digits, and a compound name is also indexed by
// its parts: "useEffect" as useeffect · use · effect, "React18" as react18 ·
// react · 18. Index and query go through the same function.

const CJK_CHAR = /[぀-ヿ㐀-䶿一-鿿豈-﫿가-힯]/
const CJK_RUNS = /[぀-ヿ㐀-䶿一-鿿豈-﫿가-힯]+|[^぀-ヿ㐀-䶿一-鿿豈-﫿가-힯]+/g
const WORDS = /[\p{L}\p{N}]+/gu
// The parts of a compound name: HTMLParser, useEffect, React18.
const PARTS = /\p{Lu}+(?!\p{Ll})|\p{Lu}?\p{Ll}+|\p{N}+|[^\p{Lu}\p{Ll}\p{N}]+/gu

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

/** The runs of a text: each Chinese run and each other word, in their own case. */
function runs(text: string): string[] {
  return (text.normalize('NFKC').match(WORDS) ?? []).flatMap((word) => word.match(CJK_RUNS) ?? [])
}

/** The runs of a query, normalized: what the reader typed, word by word. */
export function queryRuns(query: string): string[] {
  return runs(query).map((run) => run.toLowerCase())
}

export function tokenize(text: string): string[] {
  const tokens: string[] = []
  for (const run of runs(text)) {
    if (isCjk(run)) {
      if (run.length === 1) tokens.push(run)
      else for (let i = 0; i < run.length - 1; i++) tokens.push(run.slice(i, i + 2))
      continue
    }
    tokens.push(run.toLowerCase())
    const parts = run.match(PARTS) ?? []
    if (parts.length > 1) for (const part of parts) tokens.push(part.toLowerCase())
  }
  return tokens
}

/** The words of a query to look for in a result's text, longest first. */
export function needles(query: string): string[] {
  const words = queryRuns(query)
  // A Chinese run matches whole when it can; its pairs catch the rest.
  const all = new Set([...words, ...words.filter(isCjk).flatMap((run) => tokenize(run))])
  return [...all].filter(Boolean).sort((a, b) => b.length - a.length)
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

/**
 * A short passage of `text` around a match, or its opening. `words` come
 * longest first, so the whole phrase is preferred to a part of it found earlier.
 */
export function excerpt(text: string, words: string[], length = 96): string {
  const lower = fold(text)
  let at = -1
  for (const word of words) {
    at = lower.indexOf(word)
    if (at !== -1) break
  }
  if (at <= 24) return text.length > length ? `${text.slice(0, length)}…` : text
  const start = at - 24
  const end = Math.min(text.length, start + length)
  return `…${text.slice(start, end)}${end < text.length ? '…' : ''}`
}
