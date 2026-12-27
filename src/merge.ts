import { compareReviews, setSessions, targetKey, undoRating, wordKey } from './model.ts'
import type { Book, Data, Entry, ReviewEvent } from './model.ts'
import { nextReview, nextReviewV2 } from './memory.ts'
import { validateData } from './backup.ts'

export type MergeResult = { data: Data; added: number; withdrawn: number; conflicts: number; newBooks: number }
export type Restore = (next: Data, reason?: '恢复前' | '合并前', expected?: Data) => Promise<void>

// The private OCR lines stay in local backups. Device preferences are not exchanged.
export function transferPayload(data: Data) {
  const books = data.books.map(book => ({
    ...book, entries: book.entries.map(({ source: _source, ...entry }) => entry),
  }))
  return JSON.stringify({
    format: 'ci-ye-backup', version: 1,
    data: { books, events: data.events, revoked: data.revoked, session: data.session, paused: data.paused, savedSessions: data.savedSessions,
      sessionUpdatedAt: data.sessionUpdatedAt, settings: { mask: false, mnemonics: true, packRevision: data.settings.packRevision } },
  })
}

function union<T extends { id: string }>(own: T[], incoming: T[], combine: (local: T, remote: T) => T): T[] {
  const byId = new Map(own.map(row => [row.id, row]))
  for (const item of incoming) {
    const local = byId.get(item.id)
    byId.set(item.id, local ? combine(local, item) : item)
  }
  return [...byId.values()]
}

// Use event identity, never the word or a rounded timestamp, to decide what is a duplicate.
function replay(local: ReviewEvent[], remote: ReviewEvent[], revoked: Set<string>) {
  const history = union(local, remote, (a, b) => {
    if (a.sessionId !== b.sessionId || a.rating !== b.rating || a.occurredAt !== b.occurredAt ||
      a.ruleVersion !== b.ruleVersion || targetKey(a.target) !== targetKey(b.target) ||
      (a.ruleVersion === 1 && (a.streak !== b.streak || a.dueAt !== b.dueAt))) {
      throw new Error('同一条作答记录有两种内容，已停止合并。请先分别导出备份。')
    }
    return a
  }).filter(event => !revoked.has(event.id)).sort(compareReviews)
  const latest = new Map<string, ReviewEvent>()
  return history.map(event => {
    const key = targetKey(event.target)
    if (event.ruleVersion === 2) {
      const { dueAt, difficulty, streak } = nextReviewV2(latest.get(key), event.rating, Date.parse(event.occurredAt))
      event = { ...event, dueAt, difficulty, streak }
    } else if (event.ruleVersion === 3) {
      const { dueAt, difficulty, streak, stability } = nextReview(latest.get(key), event.rating, Date.parse(event.occurredAt))
      event = { ...event, dueAt, difficulty, streak, stability }
    }
    latest.set(key, event)
    return event
  })
}

function activity(data: Data) {
  if (data.sessionUpdatedAt) return Date.parse(data.sessionUpdatedAt)
  // Older editions have no explicit bookmark time.
  return data.events.reduce((at, event) => event.sessionId === data.session?.id ? Math.max(at, Date.parse(event.occurredAt)) : at, 0)
}

export function mergeData(local: Data, remote: Data): MergeResult {
  let conflicts = 0
  const mergeEntry = (a: Entry, b: Entry): Entry => {
    if (wordKey(a.word) !== wordKey(b.word)) throw new Error('同一词条在两端的英文拼写不同。请先统一拼写再同步。')
    let changed = a.chapter !== b.chapter
    const senses = union(a.senses, b.senses, (x, y) => {
      if (JSON.stringify(x) !== JSON.stringify(y)) changed = true
      return x
    })
    let mark = a.mark
    if (a.mark?.note && b.mark?.note && a.mark.note !== b.mark.note) changed = true
    else if (b.mark && (!mark || Date.parse(b.mark.changed) > Date.parse(mark.changed))) mark = b.mark
    if (changed) conflicts++
    return { ...a, senses, ...(mark && { mark }) }
  }
  const books = union(local.books, remote.books, (a: Book, b: Book) => ({
    ...a, entries: union(a.entries, b.entries, mergeEntry),
  }))
  const revoked = new Set([...(local.revoked ?? []), ...(remote.revoked ?? [])])
  const events = replay(local.events, remote.events, revoked)
  const a = activity(local), b = activity(remote)
  // Identical timestamps can occur when both sides resume the same session.
  const active = remote.session && (!local.session || b > a || (a === b && (
    remote.session.id > local.session.id || (remote.session.id === local.session.id &&
      JSON.stringify(remote.session) > JSON.stringify(local.session))
  ))) ? remote : local
  const sessions = [active.session, active.paused, ...(active.savedSessions ?? [])].flatMap(s => {
    if (!s) return []
    if (!s.undo || !revoked.has(s.undo.eventId)) return [s]
    return [undoRating({ ...active, session: s }).session!]
  })
  const settings = { ...local.settings }
  if (remote.settings.packRevision && !settings.packRevision) settings.packRevision = remote.settings.packRevision
  const data = validateData(setSessions({ books, events, session: null, settings, revoked: [...revoked].sort(), sessionUpdatedAt: active.sessionUpdatedAt }, sessions))
  const withdrawn = local.events.filter(event => revoked.has(event.id)).length
  return { data, added: events.length - local.events.length + withdrawn, withdrawn, conflicts, newBooks: books.length - local.books.length }
}
