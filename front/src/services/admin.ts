// Owner API client: editing happens in place on the public pages once the
// owner signs in with Google. Authentication is a same-origin HttpOnly cookie.
import { toArchivedArticle, type ArchivedArticle, type ArchiveEntry, type Category, type Tag, type About, type Book, type ChangelogEntry, type Project, type ProjectSection, type ReadingStatus, type SearchDocument } from './api'
import { ApiError, apiRequest, forgetSharedRequests, type ApiPage } from './http'

export const ADMIN_AUTH_EXPIRED_EVENT = 'blog-admin-auth-expired'

export class AuthError extends Error {}

function authExpired(message: string): never {
  window.dispatchEvent(new Event(ADMIN_AUTH_EXPIRED_EVENT))
  throw new AuthError(message)
}

/** JSON request against an admin endpoint. Throws AuthError on 401. */
export async function adminRequest<T>(path: string, init?: RequestInit): Promise<T> {
  try {
    return await apiRequest<T>(path, { ...init, credentials: 'include' })
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      authExpired('未授权，请重新登录')
    }
    throw error
  } finally {
    // What the owner changed must not be answered from before the change.
    if (init?.method && init.method !== 'GET') forgetSharedRequests()
  }
}

const req = adminRequest

// ---------- types ----------
export const POST_STATUS = { Draft: 0, Published: 1, Deleted: 2, Private: 3 } as const
export type StatusName = keyof typeof POST_STATUS
export const STATUS_NAME: Record<number, StatusName> = { 0: 'Draft', 1: 'Published', 2: 'Deleted', 3: 'Private' }

export interface AdminPost {
  id: number
  title: string
  content: string
  cover_url?: string | null
  category_id?: number | null
  category_name?: string | null
  status: number
  /** An access password is set. The password itself is never sent back. */
  locked?: boolean
  created_at: string
  updated_at?: string
  tags?: Array<{ id: number; name: string }>
}

// ---------- auth ----------
export interface AdminSession {
  email: string
  name: string
  picture?: string | null
}

export function googleLoginUrl(returnTo?: string): string {
  const base = (import.meta.env.VITE_API_URL as string | undefined) ?? ''
  return `${base}/api/auth/google/start${returnTo ? `?return_to=${encodeURIComponent(returnTo)}` : ''}`
}

export async function getAdminSession(signal?: AbortSignal): Promise<AdminSession | null> {
  try {
    return await apiRequest<AdminSession>('/auth/session', { credentials: 'include', signal })
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null
    throw error
  }
}

export async function logoutAdmin(): Promise<void> {
  await apiRequest<void>('/auth/logout', {
    method: 'POST',
    credentials: 'include',
  })
}

// ---------- posts ----------
/** List ALL posts (incl. drafts) — omit status. */
export async function adminListPosts(): Promise<AdminPost[]> {
  const page = await req<ApiPage<AdminPost>>(`/admin/posts?page=1&page_size=500`)
  return page.items
}

/** The owner's archive: drafts and private posts too. */
export async function adminGetArchive(): Promise<ArchivedArticle[]> {
  return (await adminRequest<ArchiveEntry[]>('/admin/posts/archive')).map(toArchivedArticle)
}

/** The owner's search index: drafts, private posts and locked bodies too. */
export async function adminGetSearchIndex(): Promise<SearchDocument[]> {
  return adminRequest<SearchDocument[]>('/admin/search')
}

export async function adminGetPost(id: number | string): Promise<AdminPost> {
  return req<AdminPost>(`/admin/posts/${id}`)
}

export interface PostPayload {
  title: string
  content: string
  cover_url?: string | null
  category_id?: number | null
  status: number
  tag_ids?: number[]
  /** Omitted keeps the current lock, null removes it, a string sets a new password. */
  password?: string | null
}

export async function createPost(p: PostPayload): Promise<AdminPost> {
  return req<AdminPost>('/admin/posts', { method: 'POST', body: JSON.stringify(p) })
}
export async function updatePost(id: number, p: Partial<PostPayload>): Promise<AdminPost> {
  return req<AdminPost>(`/admin/posts/${id}`, { method: 'PUT', body: JSON.stringify(p) })
}
export async function deletePost(id: number): Promise<void> {
  await req(`/admin/posts/${id}`, { method: 'DELETE' })
}
// ---------- books ----------
export interface BookPayload {
  title: string
  author: string
  description: string
  cover_url?: string | null
  reading_status: ReadingStatus
  progress: number
  rating?: number | null
  notes: string
  started_at?: string | null
  finished_at?: string | null
  is_public: boolean
}

export async function adminListBooks(): Promise<Book[]> {
  return req<Book[]>('/admin/books')
}

export async function createBook(payload: BookPayload): Promise<Book> {
  return req<Book>('/admin/books', { method: 'POST', body: JSON.stringify(payload) })
}

export async function updateBook(id: number, payload: Partial<BookPayload>): Promise<Book> {
  return req<Book>(`/admin/books/${id}`, { method: 'PUT', body: JSON.stringify(payload) })
}

export async function deleteBook(id: number): Promise<void> {
  await req(`/admin/books/${id}`, { method: 'DELETE' })
}

export async function deleteBookFile(fileId: number): Promise<void> {
  await req(`/admin/books/files/${fileId}`, { method: 'DELETE' })
}

// ---------- changelog ----------
export interface ChangelogPayload {
  version: string
  title: string
  content: string
  published_at?: string
  status: number
}

export async function adminListChangelog(): Promise<ChangelogEntry[]> {
  return req<ChangelogEntry[]>('/admin/changelog')
}

export async function createChangelog(payload: ChangelogPayload): Promise<ChangelogEntry> {
  return req<ChangelogEntry>('/admin/changelog', { method: 'POST', body: JSON.stringify(payload) })
}

export async function updateChangelog(id: number, payload: Partial<ChangelogPayload>): Promise<ChangelogEntry> {
  return req<ChangelogEntry>(`/admin/changelog/${id}`, { method: 'PUT', body: JSON.stringify(payload) })
}

export async function deleteChangelog(id: number): Promise<void> {
  await req(`/admin/changelog/${id}`, { method: 'DELETE' })
}

// ---------- categories ----------
export async function listCategories(): Promise<Category[]> {
  const categories = await req<Array<{ id: number; name: string }>>('/categories')
  return categories.map((category) => ({ id: String(category.id), name: category.name, count: 0 }))
}
export async function createCategory(name: string) {
  await req('/admin/categories', { method: 'POST', body: JSON.stringify({ name }) })
}
export async function updateCategory(id: string, name: string) {
  await req(`/admin/categories/${id}`, { method: 'PUT', body: JSON.stringify({ name }) })
}
export async function deleteCategory(id: string) {
  await req(`/admin/categories/${id}`, { method: 'DELETE' })
}

// ---------- tags ----------
export async function listTags(): Promise<Tag[]> {
  const tags = await req<Array<{ id: number; name: string }>>('/tags')
  return tags.map((tag) => ({ id: String(tag.id), name: tag.name, count: 0 }))
}
export async function createTag(name: string): Promise<{ id: number; name: string }> {
  return req<{ id: number; name: string }>('/admin/tags', { method: 'POST', body: JSON.stringify({ name }) })
}
export async function updateTag(id: string, name: string) {
  await req(`/admin/tags/${id}`, { method: 'PUT', body: JSON.stringify({ name }) })
}
export async function deleteTag(id: string) {
  await req(`/admin/tags/${id}`, { method: 'DELETE' })
}

// ---------- about ----------
export async function getAboutRaw(): Promise<About & { photo_url?: string }> {
  const about = await req<{ title: string; subtitle: string; content: string; photo_url?: string }>('/about')
  return { ...about, photoUrl: about.photo_url }
}
export async function updateAbout(p: { title: string; subtitle: string; content: string; photo_url?: string | null }) {
  await req('/admin/about', { method: 'PUT', body: JSON.stringify(p) })
}

// ---------- projects ----------
export interface ProjectPayload {
  name: string
  description: string
  /** A site path such as /tools/2fa, an http(s) URL, or empty. */
  url: string
  tags: string[]
  /** Only on create: the section it is added to; a project by default. */
  section?: ProjectSection
  sort_order?: number
}

export async function createProject(payload: ProjectPayload): Promise<Project> {
  return req<Project>('/admin/projects', { method: 'POST', body: JSON.stringify(payload) })
}

export async function updateProject(id: number, payload: Partial<ProjectPayload>): Promise<Project> {
  return req<Project>(`/admin/projects/${id}`, { method: 'PUT', body: JSON.stringify(payload) })
}

export async function deleteProject(id: number): Promise<void> {
  await req(`/admin/projects/${id}`, { method: 'DELETE' })
}
