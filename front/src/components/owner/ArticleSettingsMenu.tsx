import { useRef } from 'react'
import { Check, Lock, Settings2, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useDismiss } from './TermPickers'

/**
 * The article's settings, in the same small floating panel as the category and
 * tag pickers: who can see it, its password, and deleting it. Changes apply
 * when the article is saved, like everything else in the editor.
 */
export function SettingsMenu({
  open,
  onOpenChange,
  isPublic,
  onPublicChange,
  locked,
  removeLock,
  onRemoveLockChange,
  password,
  onPasswordChange,
  onDelete,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  isPublic: boolean
  onPublicChange: (value: boolean) => void
  locked: boolean
  removeLock: boolean
  onRemoveLockChange: (value: boolean) => void
  password: string
  onPasswordChange: (value: string) => void
  onDelete?: () => void
}) {
  const rootRef = useRef<HTMLSpanElement>(null)

  useDismiss(open, rootRef, () => onOpenChange(false))

  // Not positioned itself: the panel aligns with the action row's right edge,
  // so it stays put when the buttons beside the gear change, and fits on phones.
  return (
    <span ref={rootRef} className="inline-flex">
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8 rounded-full"
        onClick={() => onOpenChange(!open)}
        aria-label="文章设置"
        aria-expanded={open}
        title="可见范围、访问密码与删除"
      >
        <Settings2 />
      </Button>
      {open && (
        <div className="owner-settings-popover" role="group" aria-label="文章设置">
          <div role="radiogroup" aria-label="可见范围">
            {[true, false].map((value) => (
              <button key={String(value)} type="button" role="radio" aria-checked={isPublic === value} className="owner-menu-item" onClick={() => onPublicChange(value)}>
                {value ? '公开' : '仅自己可见'}
                {isPublic === value && <Check className="ml-auto" aria-hidden="true" />}
              </button>
            ))}
          </div>
          <div className="owner-menu-separator" />
          {locked && (
            <div className="owner-menu-row">
              <Lock aria-hidden="true" />
              <span>{removeLock ? '保存后取消加密' : '已加密'}</span>
              <button type="button" className="owner-menu-link" onClick={() => onRemoveLockChange(!removeLock)}>
                {removeLock ? '保留' : '取消加密'}
              </button>
            </div>
          )}
          {!removeLock && (
            <div className="owner-menu-row">
              <input
                type="text"
                value={password}
                onChange={(event) => onPasswordChange(event.target.value)}
                placeholder={locked ? '新密码' : '访问密码（可选）'}
                aria-label="访问密码"
                maxLength={128}
                autoComplete="off"
                spellCheck={false}
              />
              <button
                type="button"
                className="owner-menu-link"
                onClick={() => {
                  const value = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000
                  onPasswordChange(String(value).padStart(6, '0'))
                }}
              >
                随机
              </button>
            </div>
          )}
          {onDelete && (
            <>
              <div className="owner-menu-separator" />
              <button type="button" className="owner-menu-item" data-danger="" onClick={onDelete}>
                <Trash2 aria-hidden="true" /> 删除文章
              </button>
            </>
          )}
        </div>
      )}
    </span>
  )
}
