// The editor's unsaved work, kept in the browser until the article is saved.
import { POST_STATUS } from '@/services/admin'

export interface LocalPostDraft {
  title: string
  content: string
  status: number
  categoryId: number | null
  coverUrl: string | null
  tagIds: number[]
  savedAt: number
}

export type PostDraftContent = Omit<LocalPostDraft, 'savedAt'>

export const EMPTY_DRAFT: PostDraftContent = {
  title: '',
  content: '',
  status: POST_STATUS.Draft,
  categoryId: null,
  coverUrl: null,
  tagIds: [],
}

export function draftKey(id?: string): string {
  return `chuyi:post-draft:${id ?? 'new'}`
}

export function draftSnapshot(draft: PostDraftContent): string {
  return JSON.stringify({ ...draft, tagIds: [...draft.tagIds].sort((a, b) => a - b) })
}

export function readLocalDraft(key: string): LocalPostDraft | null {
  try {
    const draft = JSON.parse(localStorage.getItem(key) || 'null') as LocalPostDraft | null
    return draft && typeof draft.savedAt === 'number' ? draft : null
  } catch {
    return null
  }
}

export function storeDraft(key: string, draft: PostDraftContent): boolean {
  try { localStorage.setItem(key, JSON.stringify({ ...draft, savedAt: Date.now() })); return true } catch { return false }
}

export function removeDraft(key: string) {
  try { localStorage.removeItem(key) } catch { /* Server save success is independent of local storage. */ }
}
