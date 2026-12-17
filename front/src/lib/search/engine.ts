// The search engine itself: an index over SearchItems and the ranking of its
// results. It has no access to the network or the page, so it can be tested alone.
import MiniSearch from 'minisearch'
import { isCjk, normalize, queryRuns, tokenize } from './text'

export type SearchKind = 'command' | 'page' | 'post' | 'project' | 'link' | 'book' | 'category' | 'tag'

export type SearchAction = 'toggle-theme' | 'new-post'

/** Everything the search can find, in one shape. */
export interface SearchItem {
  id: string
  kind: SearchKind
  title: string
  /** Shown under the title: a date, a category, an author. */
  meta: string
  /** Plain text the excerpt is taken from. */
  text: string
  url?: string
  /** Router state for `url`, such as the archive's filter. */
  state?: unknown
  external?: boolean
  action?: SearchAction
  locked?: boolean
  /** Only the signed-in owner can see it. */
  hidden?: boolean
  /** Extra words that find it, never shown. */
  keywords?: string
  /** When it was written (ISO). Of two equal matches the newer leads. */
  date?: string
}

export interface SearchIndex {
  search: (query: string) => SearchItem[]
  items: Map<string, SearchItem>
}

const FIELDS = ['title', 'keywords', 'meta', 'text'] as const
const BOOST: Record<(typeof FIELDS)[number], number> = { title: 6, keywords: 3, meta: 1.5, text: 1 }
const YEAR = 365 * 24 * 60 * 60 * 1000

type Folded = Record<(typeof FIELDS)[number], string>
interface Scored {
  item: SearchItem
  score: number
}

export function buildIndex(items: SearchItem[], now = Date.now()): SearchIndex {
  const engine = new MiniSearch<SearchItem>({
    fields: [...FIELDS],
    tokenize,
    // Terms arrive already normalized by tokenize().
    processTerm: (term) => term,
    searchOptions: {
      tokenize,
      processTerm: (term) => term,
      boost: BOOST,
      combineWith: 'AND',
      // The word being typed is matched as a prefix; longer Latin words forgive a typo.
      prefix: (_term, i, terms) => i === terms.length - 1,
      fuzzy: (term) => (!isCjk(term) && term.length > 4 ? 0.2 : false),
    },
  })
  engine.addAll(items)
  const byId = new Map(items.map((item) => [item.id, item]))
  const folded = new Map<string, Folded>(items.map((item) => [item.id, {
    title: normalize(item.title),
    keywords: normalize(item.keywords ?? ''),
    meta: normalize(item.meta),
    text: normalize(item.text),
  }]))

  /** Every word must match; if nothing does, any word may. */
  function matches(query: string): Scored[] {
    const all = engine.search(query)
    const results = all.length ? all : engine.search(query, { combineWith: 'OR' })
    return results.flatMap((result) => {
      const item = byId.get(result.id)
      return item ? [{ item, score: result.score }] : []
    })
  }

  /**
   * The index holds Chinese as pairs of characters, so one character alone
   * ("擎") is looked for in the text itself: it must be there, and counts for
   * more in a title than in a body.
   */
  function withCharacters(candidates: Scored[], characters: string[]): Scored[] {
    return candidates.flatMap(({ item, score }) => {
      const fields = folded.get(item.id)!
      let found = 0
      for (const character of characters) {
        const weight = FIELDS.reduce((sum, field) => sum + (fields[field].includes(character) ? BOOST[field] : 0), 0)
        if (!weight) return []
        found += weight
      }
      return [{ item, score: score + found }]
    })
  }

  /**
   * What the word-by-word score cannot see: the query standing whole in the
   * title or the text ("搜索引擎", not 搜索 here and 引擎 there), and age.
   */
  function weight(item: SearchItem, phrase: string): number {
    const fields = folded.get(item.id)!
    let factor = 1
    if (phrase.length > 1 || isCjk(phrase)) {
      if (fields.title === phrase) factor *= 3
      else if (fields.title.includes(phrase)) factor *= 2
      else if (fields.keywords.split(' ').includes(phrase)) factor *= 1.5
      if (fields.text.includes(phrase)) factor *= 1.5
    }
    const written = item.date ? Date.parse(item.date) : NaN
    if (!Number.isNaN(written)) factor *= 1 + 0.2 * Math.exp(-Math.max(0, now - written) / YEAR)
    return factor
  }

  return {
    items: byId,
    search(query) {
      const runs = queryRuns(query)
      if (!runs.length) return []
      const characters = runs.filter((run) => run.length === 1 && isCjk(run))
      const words = runs.filter((run) => !characters.includes(run)).join(' ')
      let results = words ? matches(words) : items.map((item) => ({ item, score: 0 }))
      if (characters.length) results = withCharacters(results, characters)
      const phrase = normalize(query).replace(/\s+/g, ' ').trim()
      return results
        .map(({ item, score }) => ({ item, score: score * weight(item, phrase) }))
        .sort((a, b) => b.score - a.score)
        .map(({ item }) => item)
    },
  }
}
