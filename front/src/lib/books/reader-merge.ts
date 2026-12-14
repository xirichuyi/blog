import type { ReaderData, ReaderEntry } from './reader-state'
import type { ReaderProgress } from './book-progress'

// Field order can differ between browser-created entries and the server's JSON.
function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  const left = Object.entries(a)
  return left.length === Object.keys(b).length && left.every(([key, value]) =>
    Object.prototype.hasOwnProperty.call(b, key) && equal(value, (b as Record<string, unknown>)[key]))
}

const conflict = Symbol('conflict')
function resolve<T>(base: T, local: T, remote: T): T | typeof conflict {
  if (equal(local, base) || equal(local, remote)) return remote
  return equal(remote, base) ? local : conflict
}

function position(p: ReaderProgress | null) {
  return p ? p.kind === 'pdf' ? p.page : p.percent : -1
}

export function mergeReaderData(base: ReaderData, local: ReaderData, remote: ReaderData): ReaderData | null {
  if (base.revision !== local.revision || remote.revision < base.revision) return null
  const review = resolve(base.review, local.review, remote.review)
  const rating = resolve(base.rating, local.rating, remote.rating)
  if (review === conflict || rating === conflict) return null

  let progress = resolve(base.progress, local.progress, remote.progress)
  if (progress === conflict) {
    const a = local.progress, b = remote.progress, start = base.progress
    if (!a || !b || a.kind !== b.kind || (start && start.kind !== a.kind)) return null
    if (a.kind === 'pdf' && b.kind === 'pdf' && (a.pages !== b.pages || (start?.kind === 'pdf' && start.pages !== a.pages))) return null
    // Only choose the furthest when both devices advanced. A rewind may be intentional.
    if (Math.min(position(a), position(b)) <= position(start) || position(a) === position(b)) return null
    progress = position(a) > position(b) ? a : b
  }

  const index = (data: ReaderData) => new Map(data.entries.map(entry => [entry.id, entry]))
  const before = index(base), here = index(local), there = index(remote)
  const entries: ReaderEntry[] = []
  for (const id of new Set([...there.keys(), ...here.keys()])) {
    const entry = resolve(before.get(id), here.get(id), there.get(id))
    if (entry === conflict) return null
    if (entry) entries.push(entry)
  }
  return entries.length <= 500 ? { ...remote, progress, review, rating, entries } : null
}
