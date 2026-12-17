import { expect, test } from '@playwright/test'
import { buildIndex, type SearchItem } from '../src/lib/search/engine'
import { excerpt, needles, tokenize } from '../src/lib/search/text'
import { markdownToText, stripMarkdown } from '../src/lib/markdown-text'

const NOW = Date.parse('2026-12-17T00:00:00Z')

function post(id: string, title: string, markdown: string, date = '2026-01-01T00:00:00Z'): SearchItem {
  return { id, kind: 'post', title, meta: '', text: markdownToText(markdown), date }
}

const found = (items: SearchItem[], query: string) => buildIndex(items, NOW).search(query).map((item) => item.id)

test('markdown becomes the text a reader sees', () => {
  // Names keep their underscores; emphasis loses them.
  expect(markdownToText('把 `max_connections` 调成 1，_注意_ __init__')).toBe('把 max_connections 调成 1，注意 init')
  // Table cells stay apart, and the rule under the head goes.
  expect(markdownToText('| 名称 | 值 |\n| --- | :-: |\n| a | b |')).toBe('名称 值 a b')
  // Media directives carry addresses, not words; a gallery keeps its captions.
  expect(markdownToText(':::video {src="https://cdn.example.com/a.mp4" title="t"} :::\n正文')).toBe('正文')
  expect(markdownToText(':::gallery\n![海边](<https://cdn.example.com/1.jpg>)\n![山](<https://cdn.example.com/2.jpg>)\n:::\n之后')).toBe('海边 山 之后')
  // The search reads code; a summary does not, nor bare addresses.
  const source = '开头 https://example.com/x\n```rust\nfn main() {}\n```\n结尾'
  expect(markdownToText(source)).toContain('fn main()')
  expect(stripMarkdown(source)).toBe('开头 结尾')
  expect(stripMarkdown('一二三四五六', 4)).toBe('一二三四…')
})

test('a compound name is indexed whole and by its parts', () => {
  expect(tokenize('useEffect')).toEqual(['useeffect', 'use', 'effect'])
  expect(tokenize('React18 HTMLParser')).toEqual(['react18', 'react', '18', 'htmlparser', 'html', 'parser'])
  expect(tokenize('max_connections')).toEqual(['max', 'connections'])
  expect(tokenize('搜索引擎')).toEqual(['搜索', '索引', '引擎'])
})

test('names in code are found by any of their words', () => {
  const items = [
    post('sqlite', 'SQLite 调优', '把 `max_connections` 调成 1'),
    post('react', '组件笔记', '使用 useEffect 与 React18'),
    post('other', '随笔', '今天天气很好'),
  ]
  expect(found(items, 'max_connections')).toEqual(['sqlite'])
  expect(found(items, 'connections')).toEqual(['sqlite'])
  expect(found(items, 'effect')).toEqual(['react'])
  expect(found(items, 'useEffect')).toEqual(['react'])
  expect(found(items, 'react 18')).toEqual(['react'])
})

test('the addresses of embedded media are not searchable', () => {
  const items = [post('video', '旅行', ':::video {src="https://cdn.example.com/a.mp4"} :::\n在路上')]
  expect(found(items, 'cdn')).toEqual([])
  expect(found(items, 'mp4')).toEqual([])
  expect(found(items, '路上')).toEqual(['video'])
})

test('one Chinese character finds every text that has it', () => {
  const items = [
    post('engine', '笔记', '我们实现了一个搜索引擎'),
    post('title', '引擎盖', '汽车'),
    post('none', '随笔', '今天天气很好'),
  ]
  // Not only where it opens a pair of characters; a title counts for more.
  expect(found(items, '擎')).toEqual(['title', 'engine'])
  // Together with a word, both must be there.
  expect(found(items, '搜索 擎')).toEqual(['engine'])
})

test('the whole phrase outranks its scattered parts, and of equals the newer leads', () => {
  const scattered = post('scattered', '随笔', '搜索框很好用。另外，索引要重建，引擎也换了。搜索框、索引、引擎，搜索，索引，引擎。')
  const phrase = post('phrase', '笔记', '我们实现了一个搜索引擎')
  expect(found([scattered, phrase], '搜索引擎')[0]).toBe('phrase')

  const older = post('older', '周报', '部署流程', '2022-01-01T00:00:00Z')
  const newer = post('newer', '周报', '部署流程', '2026-12-01T00:00:00Z')
  expect(found([older, newer], '部署')).toEqual(['newer', 'older'])
  // Age only settles near ties: a title match still beats a newer body match.
  const inTitle = post('in-title', '部署手册', '正文', '2020-01-01T00:00:00Z')
  expect(found([newer, inTitle], '部署')[0]).toBe('in-title')
})

test('the excerpt shows the phrase, not an earlier part of it', () => {
  const text = `前面讲了搜索框和索引，${'铺垫'.repeat(30)}之后才说到我们实现了一个搜索引擎，然后结束。`
  expect(excerpt(text, needles('搜索引擎'), 40)).toContain('搜索引擎')
})
