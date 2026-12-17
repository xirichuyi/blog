import type { Article } from '@/services/api'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { UnlockForm } from './ArticleLock'

/** A locked article's password form, in a dialog over the list it was clicked in. */
export default function LockedArticleDialog({
  target,
  onClose,
  onUnlocked,
}: {
  target: { id: string; title: string } | null
  onClose: () => void
  onUnlocked: (article: Article) => void
}) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="max-w-sm">
        {target && (
          <UnlockForm
            key={target.id}
            articleId={target.id}
            title={target.title}
            inDialog
            titleAs={DialogTitle}
            descriptionAs={DialogDescription}
            onCancel={onClose}
            onUnlocked={onUnlocked}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
