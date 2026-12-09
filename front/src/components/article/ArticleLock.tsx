import { useState, type FormEvent } from 'react'
import { ArrowRight, Loader2, Lock } from 'lucide-react'
import { unlockArticle, type Article } from '@/services/api'
import { ApiError } from '@/services/http'

/** Shown in place of the body of a password-protected article. */
export function ArticleLock({ articleId, onUnlocked }: { articleId: string; onUnlocked: (article: Article) => void }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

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

  return (
    <section className="article-lock" aria-labelledby="article-lock-title">
      <p className="article-kicker article-lock-kicker">
        <Lock aria-hidden="true" />
        <span id="article-lock-title">Private</span>
      </p>
      <p className="article-lock-note">这篇文字只留给知道密码的人，输入后即可继续阅读。</p>
      <form onSubmit={submit} className="article-lock-form" data-invalid={error ? '' : undefined}>
        <input
          type="password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value)
            setError('')
          }}
          placeholder="访问密码"
          aria-label="访问密码"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? 'article-lock-error' : undefined}
          autoComplete="off"
          autoFocus
        />
        <button type="submit" disabled={!password || busy} aria-label="解锁">
          {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <ArrowRight aria-hidden="true" />}
        </button>
      </form>
      {error && (
        <p id="article-lock-error" role="alert" className="article-lock-error">
          {error}
        </p>
      )}
    </section>
  )
}
