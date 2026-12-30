import { compareReviews, sessionKey, sessionTimes, setSessions, targetKey, undoRating, wordKey } from './model.ts'
import type { Book, BookCover, Data, Entry, ReviewEvent, Session } from './model.ts'
import { nextReview, nextReviewV2 } from './memory.ts'
import { mergeMarks } from './marks.ts'
import { validateData } from './backup.ts'

export type Difference = {
  book: string; word: string; local: string[]; incoming: string[]; replacement: Entry
}
export type MergeResult = { data: Data; differences: Difference[]; added: number; withdrawn: number; conflicts: number; newBooks: number; covers: number }
export type Restore = (next: Data, reason?: '恢复前' | '合并前', expected?: Data) => Promise<void>

// The private OCR lines stay in local backups. Device preferences are not exchanged.
export function transferPayload(data: Data) {
  const books = data.books.map(book => ({
    ...book, entries: book.entries.map(({ source: _source, ...entry }) => entry),
  }))
  return JSON.stringify({
    format: 'ci-ye-backup', version: 1, purpose: 'sync',
    data: { books, events: data.events, revoked: data.revoked, session: data.session, paused: data.paused, savedSessions: data.savedSessions,
      taskTimes: data.taskTimes, sessionUpdatedAt: data.sessionUpdatedAt, settings: { mask: false, mnemonics: true, packRevision: data.settings.packRevision } },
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

// A finished task can leave its slot when another task starts. Keep its
// timestamp so a later sync with an offline device cannot revive the old queue.
function mergeSessions(left: Data, right: Data, revoked: Set<string>) {
  type Slot = { key: string; session?: Session; time: number; order: number }
  const slots = new Map<string,Slot>()
  for (const data of [left,right]) {
    const times = sessionTimes(data)
    const candidates = new Map<string,Slot>()
    for (const [key,stamp] of Object.entries(times)) {
      candidates.set(key, {key,time:Date.parse(stamp),order:Infinity})
    }
    const tasks = [data.session, data.paused, ...(data.savedSessions ?? [])]
    tasks.forEach((session,order) => {
      if (!session) return
      const key = sessionKey(session)
      const time = candidates.get(key)?.time ?? (order > 0 ? 0 : data.events.reduce((at,e) =>
        e.sessionId === session.id ? Math.max(at, Date.parse(e.occurredAt)) : at, 0))
      candidates.set(key,{key,session,time,order})
    })
    for (const slot of candidates.values()) {
      const old = slots.get(slot.key)
      if (!old || slot.time > old.time) slots.set(slot.key,slot)
      else if (slot.time === old.time) {
        // A removed or completed task wins ties against the old queue.
        const a = slot.session, b = old.session
        if (!a) slots.set(slot.key,slot)
        else if (b) {
          const done = a.position === a.items.length, wasDone = b.position === b.items.length
          const prefer = done !== wasDone ? done :
            a.id === b.id && a.position !== b.position ? a.position > b.position :
            slot.order !== old.order ? slot.order < old.order : JSON.stringify(a) > JSON.stringify(b)
          if (prefer) slots.set(slot.key,slot)
        }
      }
    }
  }
  const taskTimes: Data['taskTimes'] = {}
  for (const [key,slot] of slots) if (slot.time) taskTimes[key] = new Date(slot.time).toISOString()
  const ordered = [...slots.values()].sort((a,b) =>
    b.time - a.time || a.order - b.order || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
  const sessions: Session[] = []
  for (const slot of ordered) {
    let s = slot.session
    if (!s) continue
    if (s.undo && revoked.has(s.undo.eventId)) s = undoRating({ ...left, session: s }).session!
    // Completed tasks stay in taskTimes; only unfinished sessions can be resumed.
    if (s.position < s.items.length) sessions.push(s)
  }
  const sessionUpdatedAt = sessions[0] && taskTimes[sessionKey(sessions[0])]
  return { sessions, taskTimes, sessionUpdatedAt }
}

function newerCover(local: BookCover | undefined, incoming: BookCover) {
  if (!local) return true
  const delta = Date.parse(incoming.changed) - Date.parse(local.changed)
  return delta > 0 || (delta === 0 && JSON.stringify(incoming) > JSON.stringify(local))
}

// Pick a side per conflicting entry only. Unrelated additions, local raw source,
// study progress and independent annotation changes remain in the merge.
export function resolveDifferences(data: Data, differences: Difference[], selected: ReadonlySet<string>) {
  if (!selected.size) return data
  const replacements = new Map(differences.filter(d => selected.has(d.replacement.id))
    .map(d => [d.replacement.id, d.replacement]))
  return { ...data, books:data.books.map(book => ({
    ...book, entries:book.entries.map(entry => replacements.get(entry.id) ?? entry)
  })) }
}

export function mergeData(local: Data, remote: Data): MergeResult {
  const differences: Difference[] = []
  const mergeEntry = (book: string, a: Entry, b: Entry): Entry => {
    if (wordKey(a.word) !== wordKey(b.word)) throw new Error('同一词条在两端的英文拼写不同。请先统一拼写再同步。')
    const own: string[] = [], incoming: string[] = []
    function compare(label: string, left: string, right: string) {
      if (left === right) return
      own.push(label+' · '+(left || '空'))
      incoming.push(label+' · '+(right || '空'))
    }
    compare('章节',a.chapter,b.chapter)
    const senses = union(a.senses, b.senses, (x, y) => {
      if (JSON.stringify(x) !== JSON.stringify(y)) {
        const label = '义项 '+(a.senses.indexOf(x)+1)
        for (const [field, name] of [
          ['zh','释义'],['en','英文'],['pos','词性'],['ipa','音标'],['mnemonic','助记'],['soundHint','谐音'],['origin','类型']
        ] as const) compare(label+' '+name,x[field] ?? '',y[field] ?? '')
        compare(label+' 例句', x.examples.map(e=>[e.en,e.zh,e.source].join(' ')).join(' / '),
          y.examples.map(e=>[e.en,e.zh,e.source].join(' ')).join(' / '))
        compare(label+' 考试证据',JSON.stringify(x.evidence),JSON.stringify(y.evidence))
      }
      return x
    })
    if (a.mark?.note && b.mark?.note) compare('批注',a.mark.note,b.mark.note)
    const mark = mergeMarks(a.mark,b.mark)
    const entry = { ...a, senses, ...(mark && { mark }) }
    if (own.length) {
      const replacement = { ...entry, chapter:b.chapter, senses:senses.map(x => b.senses.find(y=>y.id===x.id) ?? x) }
      if (mark) replacement.mark = mergeMarks(a.mark,b.mark,true)
      differences.push({ book, word:a.word, local:own, incoming, replacement })
    }
    return entry
  }
  let covers = 0
  const books = union(local.books, remote.books, (a: Book, b: Book) => {
    const book = { ...a, entries: union(a.entries, b.entries, (x,y) => mergeEntry(a.title,x,y)) }
    if (b.cover && newerCover(a.cover,b.cover)) {
      book.cover = b.cover
      covers++
    }
    return book
  })
  const revoked = new Set([...(local.revoked ?? []), ...(remote.revoked ?? [])])
  const events = replay(local.events, remote.events, revoked)
  const { sessions, taskTimes, sessionUpdatedAt } = mergeSessions(local, remote, revoked)
  const settings = { ...local.settings }
  if (remote.settings.packRevision && !settings.packRevision) settings.packRevision = remote.settings.packRevision
  const data = validateData(setSessions({ books, events, session: null, settings, revoked: [...revoked].sort(), sessionUpdatedAt, taskTimes }, sessions))
  const withdrawn = local.events.filter(event => revoked.has(event.id)).length
  return { data, added: events.length - local.events.length + withdrawn, withdrawn, conflicts:differences.length, differences, covers, newBooks: books.length - local.books.length }
}
