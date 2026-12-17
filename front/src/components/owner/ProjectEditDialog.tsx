import { useEffect, useState } from 'react'
import { Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDelete } from './ConfirmDelete'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { createProject, deleteProject, updateProject, type ProjectPayload } from '@/services/admin'
import type { Project, ProjectSection } from '@/services/api'

const EMPTY: ProjectPayload = { name: '', description: '', url: '', tags: [] }

function splitTags(value: string): string[] {
  return value.split(/[,，、\s]+/).map((tag) => tag.trim()).filter(Boolean)
}

/** Add or edit one entry of the projects page: a project, or a bookmarked site. */
export default function ProjectEditDialog({
  project,
  section,
  onClose,
  onChanged,
}: {
  project: Project | 'new' | null
  /** The section a new entry is added to. */
  section: ProjectSection
  onClose: () => void
  onChanged: () => Promise<void> | void
}) {
  const [form, setForm] = useState<ProjectPayload>(EMPTY)
  const [tagText, setTagText] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const existing = project && project !== 'new' ? project : null
  const noun = (existing?.section ?? section) === 'link' ? '网址' : '项目'

  useEffect(() => {
    if (!project) return
    const next = project === 'new' ? EMPTY : { name: project.name, description: project.description, url: project.url, tags: project.tags }
    setForm(next)
    setTagText(next.tags.join('，'))
  }, [project])

  const save = async () => {
    setBusy(true)
    try {
      const payload = { ...form, name: form.name.trim(), url: form.url.trim(), tags: splitTags(tagText) }
      if (existing) await updateProject(existing.id, payload)
      else await createProject({ ...payload, section })
      toast.success(existing ? `${noun}已更新` : `${noun}已添加`)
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
      <Dialog open={project !== null} onOpenChange={(open) => !open && !busy && onClose()}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{existing ? `编辑${noun}` : `添加${noun}`}</DialogTitle>
            <DialogDescription>{noun === '网址' ? '填写完整网址，例如 https://example.com/。' : '链接以 / 开头表示站内页面，例如 /tools/2fa。'}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="project-name">名称</Label>
              <Input id="project-name" value={form.name} maxLength={80} onChange={(event) => setForm({ ...form, name: event.target.value })} autoFocus />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="project-description">简介</Label>
              <Textarea id="project-description" value={form.description} maxLength={500} onChange={(event) => setForm({ ...form, description: event.target.value })} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="project-url">链接</Label>
              <Input id="project-url" value={form.url} placeholder="https://… 或 /tools/…" onChange={(event) => setForm({ ...form, url: event.target.value })} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="project-tags">标签</Label>
              <Input id="project-tags" value={tagText} placeholder="工具，在线" onChange={(event) => setTagText(event.target.value)} />
              <p className="text-xs text-muted-foreground">用逗号或空格分隔，最多 8 个。</p>
            </div>
          </div>
          <DialogFooter className="gap-2 sm:justify-between">
            {existing ? (
              <Button variant="ghost" className="text-destructive hover:text-destructive" disabled={busy} onClick={() => setConfirmOpen(true)}>
                <Trash2 /> 删除
              </Button>
            ) : <span />}
            <div className="flex gap-2">
              <Button variant="outline" disabled={busy} onClick={onClose}>取消</Button>
              <Button disabled={busy || !form.name.trim()} onClick={() => void save()}>
                {busy && <Loader2 className="animate-spin" />} 保存
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDelete
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`删除「${existing?.name ?? ''}」？`}
        description={`这个${noun}会从列表中移除。`}
        onConfirm={async () => {
          if (!existing) return
          await deleteProject(existing.id)
          toast.success(`${noun}已删除`)
          await onChanged()
          onClose()
        }}
      />
    </>
  )
}
