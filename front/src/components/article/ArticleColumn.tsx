import type { ReactNode } from 'react'
import { Separator } from '@/components/ui/separator'

/**
 * The article column shared by reading and editing, so editing happens on the
 * same page: only the slots below change, never the layout around them.
 */
export function ArticleColumn({
  status,
  actions,
  category,
  date,
  meta,
  title,
  tags,
  cover,
  body,
}: {
  /** Left of the action row; editing shows its save state here. */
  status?: ReactNode
  actions: ReactNode
  category: ReactNode
  date: string
  meta?: ReactNode
  title: ReactNode
  tags?: ReactNode
  cover?: ReactNode
  body: ReactNode
}) {
  return (
    <>
      <div className="article-actions article-reveal mb-8 flex min-h-8 items-center justify-between gap-2">
        <div className="min-w-0">{status}</div>
        {/* Positioned, so a panel opened from an action aligns with the row's right edge. */}
        <div className="relative flex shrink-0 items-center gap-1">{actions}</div>
      </div>

      <div className="article-kicker article-reveal mb-5 flex flex-wrap items-center gap-x-3 gap-y-1">
        {category}
        <i aria-hidden="true" />
        <span>{date}</span>
        {meta}
      </div>

      {title}
      {tags}
      {cover}

      <Separator className="article-separator article-reveal my-9" />

      {body}
    </>
  )
}
