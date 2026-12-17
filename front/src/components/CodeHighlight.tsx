import { useEffect, useState, type CSSProperties } from 'react'
import { PrismLight as SyntaxHighlighter } from 'react-syntax-highlighter'
import { oneDark, oneLight } from 'react-syntax-highlighter/dist/esm/styles/prism'
import { CODE_BOX_STYLE, CODE_TAG_PROPS } from './CodePlain'

// Syntax highlighting, fetched only by a page that shows a code block; each
// grammar is fetched when a block in that language first appears.
type Grammar = { default: unknown }

const GRAMMARS: Record<string, () => Promise<Grammar>> = {
  bash: () => import('react-syntax-highlighter/dist/esm/languages/prism/bash'),
  c: () => import('react-syntax-highlighter/dist/esm/languages/prism/c'),
  csharp: () => import('react-syntax-highlighter/dist/esm/languages/prism/csharp'),
  css: () => import('react-syntax-highlighter/dist/esm/languages/prism/css'),
  go: () => import('react-syntax-highlighter/dist/esm/languages/prism/go'),
  graphql: () => import('react-syntax-highlighter/dist/esm/languages/prism/graphql'),
  javascript: () => import('react-syntax-highlighter/dist/esm/languages/prism/javascript'),
  jsx: () => import('react-syntax-highlighter/dist/esm/languages/prism/jsx'),
  json: () => import('react-syntax-highlighter/dist/esm/languages/prism/json'),
  markdown: () => import('react-syntax-highlighter/dist/esm/languages/prism/markdown'),
  php: () => import('react-syntax-highlighter/dist/esm/languages/prism/php'),
  powershell: () => import('react-syntax-highlighter/dist/esm/languages/prism/powershell'),
  python: () => import('react-syntax-highlighter/dist/esm/languages/prism/python'),
  ruby: () => import('react-syntax-highlighter/dist/esm/languages/prism/ruby'),
  rust: () => import('react-syntax-highlighter/dist/esm/languages/prism/rust'),
  'shell-session': () => import('react-syntax-highlighter/dist/esm/languages/prism/shell-session'),
  sql: () => import('react-syntax-highlighter/dist/esm/languages/prism/sql'),
  toml: () => import('react-syntax-highlighter/dist/esm/languages/prism/toml'),
  tsx: () => import('react-syntax-highlighter/dist/esm/languages/prism/tsx'),
  typescript: () => import('react-syntax-highlighter/dist/esm/languages/prism/typescript'),
  yaml: () => import('react-syntax-highlighter/dist/esm/languages/prism/yaml'),
}

const ALIASES: Record<string, string> = {
  sh: 'bash',
  shell: 'bash',
  js: 'javascript',
  ts: 'typescript',
  cs: 'csharp',
  md: 'markdown',
  yml: 'yaml',
}

/** One request per grammar, however many blocks ask for it. */
const registered = new Map<string, Promise<void>>()

function register(name: string): Promise<void> | undefined {
  const load = GRAMMARS[name]
  if (!load) return undefined
  let ready = registered.get(name)
  if (!ready) {
    ready = load().then((grammar) => SyntaxHighlighter.registerLanguage(name, grammar.default))
    ready.catch(() => registered.delete(name))
    registered.set(name, ready)
  }
  return ready
}

export default function CodeHighlight({ language, text, dark }: { language: string; text: string; dark: boolean }) {
  const name = ALIASES[language] ?? language
  // The names whose grammar is here; until then the code shows as plain text.
  const [ready, setReady] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    register(name)?.then(() => current && setReady(name)).catch(() => {})
    return () => { current = false }
  }, [name])

  return (
    <SyntaxHighlighter
      language={ready === name ? name : 'text'}
      style={(dark ? oneDark : oneLight) as Record<string, CSSProperties>}
      PreTag="div"
      customStyle={CODE_BOX_STYLE}
      codeTagProps={CODE_TAG_PROPS}
    >
      {text}
    </SyntaxHighlighter>
  )
}
