import { useEffect, useRef, useState } from 'react'
import { ImagePlus, Loader2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { getAboutRaw, updateAbout } from '@/services/admin'
import { imageUrl } from '@/services/api'
import { uploadImageDirect } from '@/services/upload'

/** The name, line, photo and introduction shown on the home and about pages. */
export default function AboutEditDialog({
  open,
  onOpenChange,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const [title, setTitle] = useState('')
  const [subtitle, setSubtitle] = useState('')
  const [content, setContent] = useState('')
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)
  // A failed load must never be saved back: it would overwrite the page with blanks.
  const [loaded, setLoaded] = useState(false)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setLoaded(false)
    getAboutRaw()
      .then((about) => {
        setTitle(about.title || '')
        setSubtitle(about.subtitle || '')
        setContent(about.content || '')
        setPhotoUrl(about.photo_url ?? null)
        setLoaded(true)
      })
      .catch((error) => toast.error('个人资料加载失败', { description: (error as Error).message }))
  }, [open])

  async function uploadPhoto(file: File) {
    setUploading(true)
    try {
      setPhotoUrl(await uploadImageDirect(file))
    } catch (error) {
      toast.error('上传失败', { description: (error as Error).message })
    } finally {
      setUploading(false)
    }
  }

  async function save() {
    setSaving(true)
    try {
      await updateAbout({ title, subtitle, content, photo_url: photoUrl })
      toast.success('已保存')
      onSaved()
      onOpenChange(false)
    } catch (error) {
      toast.error('保存失败', { description: (error as Error).message })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>编辑个人资料</DialogTitle>
          <DialogDescription>显示在首页和关于页。</DialogDescription>
        </DialogHeader>
        {!loaded ? (
          <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> 加载中…</div>
        ) : (
          <div className="grid gap-5">
            <div className="flex flex-wrap items-center gap-4">
              <Avatar className="size-16 border">
                <AvatarImage src={photoUrl ? imageUrl(photoUrl) : undefined} alt={title || '头像'} />
                <AvatarFallback>{title.slice(0, 1).toUpperCase() || 'C'}</AvatarFallback>
              </Avatar>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) void uploadPhoto(file)
                event.target.value = ''
              }} />
              <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={uploading}>
                {uploading ? <Loader2 className="animate-spin" /> : <ImagePlus />} {photoUrl ? '更换头像' : '上传头像'}
              </Button>
              {photoUrl && <Button variant="ghost" size="sm" onClick={() => setPhotoUrl(null)}><X /> 移除</Button>}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="about-title">名字</Label>
                <Input id="about-title" value={title} onChange={(event) => setTitle(event.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="about-subtitle">一句话介绍</Label>
                <Input id="about-subtitle" value={subtitle} onChange={(event) => setSubtitle(event.target.value)} />
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="about-content">简介（Markdown；首页按段落显示）</Label>
              <Textarea id="about-content" className="min-h-48 font-mono text-sm" value={content} onChange={(event) => setContent(event.target.value)} />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>取消</Button>
          <Button disabled={!loaded || saving || uploading} onClick={() => void save()}>
            {saving && <Loader2 className="animate-spin" />} 保存
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
