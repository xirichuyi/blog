import { lazy, Suspense, useState, type ElementType, type FormEvent, type MouseEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Loader2, Lock } from 'lucide-react'
import { hasRememberedPassword, unlockArticle, type Article } from '@/services/api'
import { ApiError } from '@/services/http'
import { useAdminAuth } from '@/providers/admin-auth'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

// Lists show it only when a locked article is clicked: visitors who never do
// are not sent the dialog's code.
const LockedArticleDialog = lazy(() => import('./LockedArticleDialog'))

interface UnlockFormProps {
  articleId: string
  title: string
  onUnlocked: (article: Article) => void
  /** In the dialog: a cancel button, and the dialog's own title and description elements. */
  onCancel?: () => void
  inDialog?: boolean
  titleAs?: ElementType
  descriptionAs?: ElementType
}

/** The password form of a locked article, in the dialog and on the page. */
export function UnlockForm({
  articleId,
  title,
  onUnlocked,
  onCancel,
  inDialog = false,
  titleAs: Title = 'h2',
  descriptionAs: Description = 'p',
}: UnlockFormProps) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const errorId = `article-unlock-error-${articleId}`

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!password || busy) return
    setBusy(true)
    setError('')
    try {
      onUnlocked(await unlockArticle(articleId, password))
    } catch (unlockError) {
      setError(
        unlockError instanceof ApiError && (unlockError.status === 401 || unlockError.status === 429)
          ? unlockError.message
          : '解锁失败，请稍后再试',
      )
      setBusy(false)
    }
  }

  const field = (
    <Input
      type="password"
      value={password}
      onChange={(event) => {
        setPassword(event.target.value)
        setError('')
      }}
      placeholder="访问密码"
      aria-label="访问密码"
      aria-invalid={Boolean(error)}
      aria-describedby={error ? errorId : undefined}
      autoComplete="off"
      autoFocus
      className="article-unlock-input"
    />
  )
  const submitButton = (
    <Button type="submit" disabled={!password || busy} aria-label="解锁" className={inDialog ? undefined : 'shrink-0'}>
      {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
      解锁
    </Button>
  )

  return (
    <div className="article-unlock grid gap-4">
      <div className="grid gap-1 text-left">
        <Title className="literary-title flex items-center gap-2 text-base leading-snug">
          <Lock className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          这篇文章已加密
        </Title>
        <Description className="text-[0.86rem] leading-[1.8] text-muted-foreground">
          {inDialog ? (
            <>
              <span className="article-unlock-title">「{title}」</span>需要访问密码。
            </>
          ) : (
            '输入访问密码后阅读。'
          )}
        </Description>
      </div>
      <form onSubmit={submit} className="grid gap-2">
        {inDialog ? field : <div className="flex gap-2">{field}{submitButton}</div>}
        {error && (
          <p id={errorId} role="alert" className="article-unlock-error text-xs">
            {error}
          </p>
        )}
        {inDialog && (
          <div className="mt-2 flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onCancel}>
              取消
            </Button>
            {submitButton}
          </div>
        )}
      </form>
    </div>
  )
}

/** Shown in place of the body when a locked article is opened by its address. */
export function ArticleLock({ articleId, title, onUnlocked }: { articleId: string; title: string; onUnlocked: (article: Article) => void }) {
  return (
    <section className="article-lock-card" aria-label="已加密文章">
      <UnlockForm articleId={articleId} title={title} onUnlocked={onUnlocked} />
    </section>
  )
}

/**
 * Locked articles in a list ask for their password in a dialog before opening,
 * instead of opening onto a locked page. The owner, an article already unlocked
 * in this tab, and a click meant for a new tab go straight through.
 */
export function useLockedArticleGate(): {
  gate: (article: Pick<Article, 'id' | 'title' | 'locked'>) => (event: MouseEvent<HTMLAnchorElement>) => void
  dialog: ReactNode
} {
  const { session } = useAdminAuth()
  const navigate = useNavigate()
  const [target, setTarget] = useState<{ id: string; title: string } | null>(null)
  // Mounted from the first click on, so later ones open and close it with its animation.
  const [needed, setNeeded] = useState(false)

  const gate = (article: Pick<Article, 'id' | 'title' | 'locked'>) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (!article.locked || session || hasRememberedPassword(article.id)) return
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    setNeeded(true)
    setTarget({ id: article.id, title: article.title })
  }

  const dialog = needed && (
    <Suspense fallback={null}>
      <LockedArticleDialog
        target={target}
        onClose={() => setTarget(null)}
        onUnlocked={(article) => {
          setTarget(null)
          navigate(`/article/${article.id}`, { state: { unlockedArticle: article } })
        }}
      />
    </Suspense>
  )

  return { gate, dialog }
}
