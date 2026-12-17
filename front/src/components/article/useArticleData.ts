import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import {
  getAdjacentArticles,
  getArticle,
  toArticle,
  type AdjacentArticles,
  type Article,
} from '@/services/api'
import { adminGetPost, type AdminPost } from '@/services/admin'

function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
}

function isAbort(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError'
}

/**
 * The article of the reading page and its neighbours: loaded for a visitor,
 * and opened for the signed-in owner where a visitor could not read it (a
 * draft, a private post, a password-protected body). `/article/new` starts
 * from an empty article.
 */
export function useArticleData(id: string | undefined, signedIn: boolean) {
  const location = useLocation()
  const [reloadKey, setReloadKey] = useState(0)
  const loadedIdRef = useRef<string | undefined>()
  const [article, setArticle] = useState<Article | null>(null)
  const [adjacent, setAdjacent] = useState<AdjacentArticles>({})
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    if (id === 'new') {
      const now = new Date().toISOString()
      setArticle({ id: 'new', title: '', excerpt: '', content: '', date: formatDay(now), rawDate: now, category: '', tags: [], locked: false })
      setAdjacent({})
      setError(null)
      return
    }
    const controller = new AbortController()
    // A reload of the same article refreshes quietly; a new article starts clean.
    const sameArticle = loadedIdRef.current === id
    loadedIdRef.current = id
    if (!sameArticle) {
      setArticle(null)
      setAdjacent({})
      setError(null)
    }
    // Unlocked from a list's dialog: the post is already here, no second request.
    const handed = (location.state as { unlockedArticle?: Article } | null)?.unlockedArticle
    Promise.all([
      handed?.id === id ? handed : getArticle(id, controller.signal),
      getAdjacentArticles(id, controller.signal).catch((error: unknown) => {
        if (isAbort(error)) throw error
        return {}
      }),
    ])
      .then(([nextArticle, nextAdjacent]) => {
        setArticle(nextArticle)
        setAdjacent(nextAdjacent)
      })
      .catch((error: unknown) => {
        if (isAbort(error)) return
        setError(error instanceof Error ? error.message : String(error))
      })

    return () => controller.abort()
  }, [id, reloadKey])

  /** What the owner's API returned: shown as it is, a locked body included. */
  const showOwnerPost = useCallback((post: AdminPost) => {
    setArticle({ ...toArticle(post), unlocked: post.locked ? true : undefined })
  }, [])

  // Drafts and private posts are not public; the signed-in owner still opens them.
  useEffect(() => {
    if (!error || !signedIn || !id) return
    const controller = new AbortController()
    adminGetPost(id)
      .then((post) => {
        if (controller.signal.aborted) return
        showOwnerPost(post)
        setError(null)
      })
      .catch(() => { /* Keep the original error. */ })
    return () => controller.abort()
  }, [error, id, signedIn, showOwnerPost])

  // The signed-in owner reads a password-protected article without its password.
  // Until that answer comes, the body stays empty rather than flashing the lock.
  const [ownerOpenFailed, setOwnerOpenFailed] = useState<string | null>(null)
  const ownerMayOpen = Boolean(article?.locked && !article.unlocked && signedIn && ownerOpenFailed !== article.id)
  useEffect(() => {
    if (!ownerMayOpen || !article) return
    let cancelled = false
    const articleId = article.id
    adminGetPost(articleId)
      .then((post) => {
        if (!cancelled) setArticle({ ...toArticle(post), unlocked: true })
      })
      .catch(() => {
        if (!cancelled) setOwnerOpenFailed(articleId)
      })
    return () => { cancelled = true }
  }, [ownerMayOpen, article?.id]) // The id is enough: the article object changes when it opens.

  const reload = useCallback(() => setReloadKey((key) => key + 1), [])

  return { article, setArticle, adjacent, error, ownerMayOpen, reload, showOwnerPost }
}
