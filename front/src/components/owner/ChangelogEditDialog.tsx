import { useEffect, useState } from 'react'
import { Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDelete } from './ConfirmDelete'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { createChangelog, deleteChangelog, updateChangelog } from '@/services/admin'
import type { ChangelogEntry } from '@/services/api'

function localDate(iso?: string): string {
  const date = iso ? new Date(iso) : new Date()
  const offset = date.getTimezoneOffset() * 60_000
  return new Date(date.getTime() - offset).toISOString().slice(0, 10)
}

/** Add or edit one changelog entry. */
export default function ChangelogEditDialog({
  entry,
  onClose,
  onChanged,
}: {
  entry: ChangelogEntry | 'new' | null
  onClose: () => void
  onChanged: () => Promise<void> | void
}) {
  const [version, setVersion] = useState('')
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [date, setDate] = useState(localDate())
  const [published, setPublished] = useState(true)
  const [busy, setBusy] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const existing = entry && entry !== 'new' ? entry : null

  useEffect(() => {
    if (!entry) return
    setVersion(existing?.version ?? '')
    setTitle(existing?.title ?? '')
    setContent(existing?.content ?? '')
    setDate(localDate(existing?.published_at))
    setPublished(existing ? existing.status === 1 : true)
  }, [entry, existing])

  const save = async () => {
    setBusy(true)
    try {
      // Keep the original time of day when only the date is unchanged.
      const publishedAt = existing && localDate(existing.published_at) === date
        ? existing.published_at
        : new Date(`${date}T12:00:00`).toISOString()
      const payload = { version: version.trim(), title: title.trim(), content, published_at: publishedAt, status: published ? 1 : 0 }
      if (existing) await updateChangelog(existing.id, payload)
      else await createChangelog(payload)
      toast.success('已保存')
      await onChanged()
      onClose()
    } catch (error) {
      toast.error('保存失败', { description: (error as Error).message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Dialog open={entry !== null} onOpenChange={(open) => !open && !busy && onClose()}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{existing ? '编辑记录' : '新增记录'}</DialogTitle>
            <DialogDescription>正文支持 Markdown。</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-[8rem_minmax(0,1fr)_10rem]">
              <div className="grid gap-2">
                <Label htmlFor="changelog-version">版本</Label>
                <Input id="changelog-version" value={version} placeholder="v1.2" onChange={(event) => setVersion(event.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="changelog-title">标题</Label>
                <Input id="changelog-title" value={title} onChange={(event) => setTitle(event.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="changelog-date">日期</Label>
                <Input id="changelog-date" type="date" value={date} onChange={(event) => setDate(event.target.value || localDate())} />
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="changelog-content">内容</Label>
              <Textarea id="changelog-content" className="min-h-48 font-mono text-sm" value={content} onChange={(event) => setContent(event.target.value)} />
            </div>
            <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 accent-primary" checked={published} onChange={(event) => setPublished(event.target.checked)} />
              公开显示
            </label>
          </div>
          <DialogFooter className="gap-2 sm:justify-between">
            {existing ? (
              <Button variant="ghost" className="text-destructive hover:text-destructive" disabled={busy} onClick={() => setConfirmOpen(true)}>
                <Trash2 /> 删除
              </Button>
            ) : <span />}
            <div className="flex gap-2">
              <Button variant="outline" disabled={busy} onClick={onClose}>取消</Button>
              <Button disabled={busy || !title.trim() || !content.trim()} onClick={() => void save()}>
                {busy && <Loader2 className="animate-spin" />} 保存
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDelete
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`删除「${existing?.title ?? ''}」？`}
        description="这条更新记录会被永久删除。"
        onConfirm={async () => {
          if (!existing) return
          await deleteChangelog(existing.id)
          toast.success('已删除')
          await onChanged()
          onClose()
        }}
      />
    </>
  )
}
