import type { CSSProperties } from 'react'

// A code block's box, shared by the plain text shown at once and the
// highlighted code that replaces it, so nothing moves when it arrives.
export const CODE_BOX_STYLE: CSSProperties = {
  margin: 0,
  padding: '1.25rem 1.35rem 1.4rem',
  background: 'transparent',
  fontSize: 13,
  lineHeight: 1.75,
}

export const CODE_TAG_PROPS = {
  className: 'md-code-source',
  style: { fontFamily: 'var(--font-code)' },
}

export function PlainCode({ text }: { text: string }) {
  return (
    <div style={{ ...CODE_BOX_STYLE, overflow: 'auto', whiteSpace: 'pre', tabSize: 2 }}>
      <code {...CODE_TAG_PROPS}>{text}</code>
    </div>
  )
}
