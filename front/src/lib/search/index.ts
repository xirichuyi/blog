import MiniSearch, { type SearchResult as MiniResult } from 'minisearch'
import { getAbout, getSearchIndex, listBooks, listProjects, type SearchDocument } from '@/services/api'
import { adminGetSearchIndex, POST_STATUS } from '@/services/admin'
import { isCjk, markdownToText, tokenize } from './text'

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
}

/** Groups in the order they are listed when equally relevant. */
export const KIND_LABEL: Record<SearchKind, string> = {
  command: '操作',
  page: '页面',
  post: '文章',
  project: '项目与工具',
  link: '常用网址',
  book: '书架',
  category: '分类',
  tag: '标签',
}

export const PAGES: SearchItem[] = [
  { id: 'page:/', kind: 'page', title: '首页', meta: '/', text: '', url: '/', keywords: 'home 主页 jamie chuyi' },
  { id: 'page:/articles', kind: 'page', title: '文章归档', meta: '/articles', text: '', url: '/articles', keywords: 'articles archive 博客 全部文章' },
  { id: 'page:/projects', kind: 'page', title: '在线工具与自建项目', meta: '/projects', text: '', url: '/projects', keywords: 'projects tools 工具' },
  { id: 'page:/books', kind: 'page', title: '书架', meta: '/books', text: '', url: '/books', keywords: 'books reading 读书 阅读' },
  { id: 'page:/about', kind: 'page', title: '关于', meta: '/about', text: '', url: '/about', keywords: 'about me 我 简介' },
  { id: 'page:guestbook', kind: 'page', title: '来信', meta: '首页 · 留言', text: '', url: '/#guestbook', keywords: 'guestbook 留言 评论' },
]

function commands(owner: boolean): SearchItem[] {
  return [
    { id: 'command:theme', kind: 'command', title: '切换深色 / 浅色', meta: '外观', text: '', action: 'toggle-theme', keywords: 'theme dark light 主题 深色 浅色 夜间' },
    ...(owner ? [{ id: 'command:new-post', kind: 'command' as const, title: '写新文章', meta: '编辑', text: '', action: 'new-post' as const, keywords: 'new post write 新建 写作' }] : []),
  ]
}

const date = (value: string) => value.slice(0, 10)

function postItems(documents: SearchDocument[]): SearchItem[] {
  return documents.map((post) => ({
    id: `post:${post.id}`,
    kind: 'post',
    title: post.title,
    meta: [post.category_name, date(post.created_at)].filter(Boolean).join(' · '),
    text: markdownToText(post.content),
    url: `/article/${post.id}`,
    locked: post.locked,
    hidden: post.status !== POST_STATUS.Published,
    keywords: [post.category_name, ...post.tags].filter(Boolean).join(' '),
  }))
}

/** Each category and tag, leading to the archive filtered by it. */
function termItems(documents: SearchDocument[]): SearchItem[] {
  const count = (names: string[]) => names.reduce((map, name) => map.set(name, (map.get(name) ?? 0) + 1), new Map<string, number>())
  const published = documents.filter((post) => post.status === POST_STATUS.Published)
  const categories = count(published.flatMap((post) => post.category_name ?? []))
  const tags = count(published.flatMap((post) => post.tags))
  return [
    ...[...categories].map(([name, n]) => ({ id: `category:${name}`, kind: 'category' as const, title: name, meta: `${n} 篇文章`, text: '', url: '/articles', state: { filter: { type: 'category', value: name } } })),
    ...[...tags].map(([name, n]) => ({ id: `tag:${name}`, kind: 'tag' as const, title: name, meta: `${n} 篇文章`, text: '', url: '/articles', state: { filter: { type: 'tag', value: name } } })),
  ]
}

/** Loads every source; one that fails leaves the others searchable. */
async function loadItems(owner: boolean): Promise<SearchItem[]> {
  const settle = <T,>(promise: Promise<T>, fallback: T) => promise.catch(() => fallback)
  const [posts, projects, books, about] = await Promise.all([
    settle(owner ? adminGetSearchIndex() : getSearchIndex(), []),
    settle(listProjects(), []),
    settle(listBooks(), []),
    settle(getAbout().then((data) => markdownToText(data.content)), ''),
  ])
  return [
    // The about page is found by what it says, too.
    ...PAGES.map((page) => (page.id === 'page:/about' ? { ...page, text: about } : page)),
    ...postItems(posts),
    ...termItems(posts),
    // Projects, and the bookmarked sites listed beneath them (常用网址).
    ...projects.map((project): SearchItem => ({
      id: `project:${project.id}`,
      kind: project.section === 'link' ? 'link' : 'project',
      title: project.name,
      meta: project.url.replace(/^https?:\/\//, '').replace(/\/$/, '') || project.tags.join(' · '),
      text: project.description,
      url: project.url || '/projects',
      external: /^https?:\/\//.test(project.url),
      keywords: project.tags.join(' '),
    })),
    ...books.map((book): SearchItem => ({
      id: `book:${book.id}`,
      kind: 'book',
      title: book.title,
      meta: book.author,
      text: markdownToText([book.description, book.notes].filter(Boolean).join(' ')),
      url: '/books',
    })),
  ]
}

export interface SearchIndex {
  search: (query: string) => SearchItem[]
  items: Map<string, SearchItem>
}

function buildIndex(items: SearchItem[]): SearchIndex {
  const engine = new MiniSearch<SearchItem>({
    fields: ['title', 'keywords', 'meta', 'text'],
    tokenize,
    // Terms arrive already normalized by tokenize().
    processTerm: (term) => term,
    searchOptions: {
      tokenize,
      processTerm: (term) => term,
      boost: { title: 6, keywords: 3, meta: 1.5, text: 1 },
      combineWith: 'AND',
      // The word being typed is matched as a prefix; longer Latin words forgive a typo.
      prefix: (_term, i, terms) => i === terms.length - 1,
      fuzzy: (term) => (!isCjk(term) && term.length > 4 ? 0.2 : false),
    },
  })
  engine.addAll(items)
  const byId = new Map(items.map((item) => [item.id, item]))
  const toItems = (results: MiniResult[]) => results.flatMap((result) => byId.get(result.id) ?? [])
  return {
    items: byId,
    search(query) {
      // Every word must match; if nothing does, any word may.
      const all = engine.search(query)
      return toItems(all.length ? all : engine.search(query, { combineWith: 'OR' }))
    },
  }
}

/** Built once per visit (again after signing in or out), on the first search. */
const cache = new Map<boolean, Promise<SearchIndex>>()

export function loadSearchIndex(owner: boolean): Promise<SearchIndex> {
  let index = cache.get(owner)
  if (!index) {
    index = loadItems(owner).then((items) => buildIndex([...commands(owner), ...items]))
    index.catch(() => cache.delete(owner))
    cache.set(owner, index)
  }
  return index
}
