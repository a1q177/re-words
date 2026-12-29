import { estimatedRecall, nextReview, RULE_VERSION } from './memory.ts'
import type { PadMode } from './swipe.ts'
import { rotateToFront } from './picker.ts'

export const RATINGS = ['known', 'hard', 'again'] as const
export type Rating = typeof RATINGS[number]
export type Exam = '四级' | '六级' | '考研'
export type Example = { en: string; zh: string; source: string }
export type ExamEvidence = { exam: Exam; source: string; metric?: string; period?: string; count?: number }
export type Sense = {
  id: string
  pos: string
  zh: string
  en: string
  ipa: string
  origin: 'book' | 'supplement'
  examples: Example[]
  mnemonic: string
  soundHint?: string
  evidence: ExamEvidence[]
}
export type Entry = {
  id: string
  word: string
  chapter: string
  flags: string[]
  senses: Sense[]
  mark?: {
    star: boolean; color: '' | 'mint' | 'gold' | 'rose'; note: string; changed: string
    times?: Partial<Record<'star' | 'color' | 'note', string>>
  }
  source?: { name: string; line: number; raw: string }
}
export const coverColors = ['indigo','sea','amber','plum','umber','rosewood'] as const
export type BookCover = { changed:string; color?:typeof coverColors[number]; label?:string; image?:string }
export type Book = { cover?:BookCover; id: string; title: string; createdAt: string; entries: Entry[]; demo?: boolean; cetRevision?: number }
export type Scope = { bookId: string; unit: string; letter: string; search: string; markedOnly?: boolean }
export type Target = { kind: 'word' | 'sense'; id: string; bookId: string }
export type StudyItem = { target: Target; entryIds: string[]; senseId?: string }
export type CardStyle = 'word' | 'example'
export const sharedPurposes = ['starred','mistakes','spelling','dictation'] as const
export type Session = {
  id: string
  title: string
  mode: 'book' | 'cards'
  purpose?: 'daily' | 'difficult' | typeof sharedPurposes[number]
  cardStyle: CardStyle
  includeSupplements: boolean
  scope?: Scope
  extraSenseIds?: string[]
  items: StudyItem[]
  position: number
  shuffled?: boolean
  viewingMiss?: boolean
  /** Bumped when reordering the remaining queue, to reset the current card UI. */
  pickSeq?: number
  undo?: { eventId: string; position: number; length: number; insertedAt?: number }
}
export type ReviewEvent = {
  id: string
  sessionId: string
  target: Target
  rating: Rating
  occurredAt: string
  dueAt: string
  streak: number
  ruleVersion: 1 | 2 | 3
  difficulty?: number
  /** v3 memory state: minutes until recall is estimated at 90%. */
  stability?: number
}
export type Plan = { bookId: string; limit: number; adaptive: boolean; shuffle?: boolean }
export type Settings = { plan?: Plan; mask: boolean; mnemonics: boolean; packRevision?: number; touchpad?: PadMode }
export type Data = {
  books: Book[]; events: ReviewEvent[]; session: Session | null; settings: Settings
  /** Most recently paused task (original v0.8 slot). */
  paused?: Session
  savedSessions?: Session[]
  sessionUpdatedAt?: string
  taskTimes?: Record<string, string>
  revoked?: string[]
}
export type Group = { word: string; key: string; entries: Entry[] }

export function makeId(): string {
  if (crypto.randomUUID) return crypto.randomUUID()
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export const wordKey = (word: string) => word.normalize('NFKC').replace(/[’‘]/g, "'").trim().replace(/\s+/g, ' ').toLowerCase()
export const targetKey = (target: Target) => JSON.stringify([target.bookId, target.kind, target.id])
export const emptyScope = (bookId: string): Scope => ({ bookId, unit: '', letter: '', search: '' })
export const newSense = (origin: Sense['origin'] = 'book'): Sense => ({
  id: makeId(), pos: '', zh: '', en: '', ipa: '', origin, examples: [], mnemonic: '', evidence: [],
})

export function groupEntries(entries: Entry[]): Group[] {
  const groups = new Map<string, Group>()
  for (const entry of entries) {
    const key = wordKey(entry.word)
    const group = groups.get(key)
    if (group) group.entries.push(entry)
    else groups.set(key, { word: entry.word, key, entries: [entry] })
  }
  return [...groups.values()]
}

export function isMarked(entry: Entry) {
  return !!(entry.mark?.star || entry.mark?.note || entry.mark?.color)
}

export function filterEntries(book: Book, scope: Scope) {
  const search = wordKey(scope.search)
  return book.entries.filter((entry) => {
    if (scope.markedOnly && !isMarked(entry)) return false
    if (scope.unit === '未分组' && entry.chapter) return false
    const isUnit = /^U\d+$/.test(scope.unit)
    if (scope.unit && scope.unit !== '未分组' && (
      isUnit ? entry.chapter.match(/^U\d+/)?.[0] !== scope.unit : entry.chapter !== scope.unit
    )) return false
    const word = wordKey(entry.word)
    if (scope.letter === '#' ? /^[a-z]/.test(word) : Boolean(scope.letter && !word.startsWith(scope.letter.toLowerCase()))) return false
    return !search || word.includes(search) || entry.senses.some((sense) =>
      wordKey(`${sense.zh} ${sense.en}`).includes(search))
  })
}

export function startReading(book: Book, scope: Scope, includeSupplements = false): Session {
  return {
    id: makeId(), title: book.title, mode: 'book', cardStyle: 'word', scope, includeSupplements, position: 0,
    items: groupEntries(filterEntries(book, scope)).map((group) => ({
      target: { bookId: book.id, kind: 'word', id: group.key },
      entryIds: group.entries.map(({ id }) => id),
    })),
  }
}

export function startCards(book: Book, scope: Scope, cardStyle: CardStyle, includeSupplements: boolean, extraSenseIds: string[] = []): Session {
  const session = { ...startReading(book, scope, includeSupplements), mode: 'cards' as const, cardStyle }
  if (cardStyle === 'word') return session
  const entries = new Map(book.entries.map((entry) => [entry.id, entry]))
  session.items = session.items.flatMap((item) => {
    const contextual: StudyItem[] = []
    let needsWordCard = false
    for (const entryId of item.entryIds) {
      const entry = entries.get(entryId)
      if (!entry) continue
      for (const sense of entry.senses) {
        if (sense.origin === 'supplement' && !includeSupplements) continue
        if (sense.examples.some((example) => example.en.trim())) {
          contextual.push({
            target: { bookId: book.id, kind: 'sense', id: sense.id },
            entryIds: [entryId], senseId: sense.id,
          })
        } else needsWordCard = true
      }
    }
    if (needsWordCard || !contextual.length) contextual.push(item)
    return contextual
  })
  if (extraSenseIds.length) {
    const queued = new Set(session.items.map((item) => item.senseId))
    const extra = new Set(extraSenseIds)
    for (const entry of book.entries) {
      for (const sense of entry.senses) {
        if (!extra.has(sense.id) || queued.has(sense.id) || !sense.examples.some((example) => example.en.trim())) continue
        session.items.push({ target: { bookId: book.id, kind: 'sense', id: sense.id }, entryIds: [entry.id], senseId: sense.id })
        queued.add(sense.id)
      }
    }
  }
  return session
}

export function latestReviews(events: ReviewEvent[]) {
  const latest = new Map<string, ReviewEvent>()
  for (const event of events) {
    const key = targetKey(event.target)
    const previous = latest.get(key)
    if (!previous || compareReviews(previous, event) <= 0) latest.set(key, event)
  }
  return latest
}

export function compareReviews(a: ReviewEvent, b: ReviewEvent) {
  return Date.parse(a.occurredAt) - Date.parse(b.occurredAt) || (a.id === b.id ? 0 : a.id < b.id ? -1 : 1)
}

export function resolveItem(book: Book, item: StudyItem) {
  const desired = new Set(item.entryIds)
  const entries = book.entries.filter((entry) => desired.has(entry.id))
  const owner = item.senseId ? entries.find((entry) => entry.senses.some((sense) => sense.id === item.senseId)) : entries[0]
  return { entries, word: owner?.word ?? '', sense: owner?.senses.find((sense) => sense.id === item.senseId) }
}

export function lookupTarget(books: Book[], target: Target): StudyItem | null {
  const book = books.find(({ id }) => id === target.bookId)
  if (!book) return null
  if (target.kind === 'sense') {
    const owner = book.entries.find((entry) => entry.senses.some((sense) => sense.id === target.id))
    return owner ? { target, senseId: target.id, entryIds: [owner.id] } : null
  }
  const entryIds = book.entries.filter((entry) => wordKey(entry.word) === target.id).map(({ id }) => id)
  return entryIds.length ? { target, entryIds } : null
}

export function getReviewQueue(data: Data, filter: 'due' | 'all' | Rating, now = new Date()) {
  const timeline = [...latestReviews(data.events).values()]
    .filter(event => filter === 'all' || (filter === 'due' ? Date.parse(event.dueAt) <= now.getTime() : event.rating === filter))
  if (!timeline.length) return []
  const words = new Map<string, string[]>()
  const senses = new Map<string, string>()
  for (const book of data.books) for (const entry of book.entries) {
    const key = targetKey({ bookId: book.id, kind: 'word', id: wordKey(entry.word) })
    const ids = words.get(key) ?? []
    ids.push(entry.id)
    words.set(key, ids)
    for (const sense of entry.senses) senses.set(targetKey({ bookId: book.id, kind: 'sense', id: sense.id }), entry.id)
  }
  return timeline.flatMap((event) => {
    const target = event.target
    const key = targetKey(target)
    const owner = senses.get(key)
    const ids = words.get(key)
    const item: StudyItem | undefined = owner ? { target, entryIds: [owner], senseId: target.id } :
      ids ? { target, entryIds: ids } : undefined
    return item ? [{ event, item, recall: estimatedRecall(event, now.getTime()) }] : []
  }).sort((a,b) => (filter === 'due' ? a.recall - b.recall : 0) ||
    Date.parse(a.event.dueAt) - Date.parse(b.event.dueAt) || (b.event.difficulty ?? 5) - (a.event.difficulty ?? 5))
}

export function startReview(items: StudyItem[], title: string): Session {
  return { id: makeId(), title, mode: 'cards', cardStyle: 'example', includeSupplements: true, items, position: 0 }
}

// Fisher–Yates on a copy. Only a deliberate reshuffle excludes the current
// card from first place, so a fresh daily draw can still include any word.
export function randomOrder<T>(source: T[], changeFirst = false): T[] {
  const items = source.slice()
  for (let i = 0; i < items.length - 1; i++) {
    const from = i === 0 && changeFirst ? 1 : i
    const j = from + Math.floor(Math.random() * (items.length - from))
    const item = items[i]
    items[i] = items[j]
    items[j] = item
  }
  return items
}

export function studyOrder(session: Session, shuffle: boolean): Session {
  return shuffle ? { ...session, shuffled: true, items: randomOrder(session.items) } : session
}

export function shuffleRemaining(data: Data): Data {
  const session = data.session
  if (!session || session.viewingMiss || session.items.length - session.position < 2) return data
  const { items, position, undo } = session
  // Keep the exact repeat identifiable even after a JSON round trip creates
  // two separate objects for the same card. Older queues appended it last.
  const order = randomOrder(Array.from({ length: items.length - position }, (_, i) => position + i), true)
  const repeat = undo?.insertedAt ?? (undo && undo.length < items.length ? undo.length : undefined)
  return { ...data, session: {
    ...session, shuffled: true, pickSeq: (session.pickSeq ?? 0) + 1,
    items: [...items.slice(0, position), ...order.map(i => items[i])],
    ...(undo && repeat !== undefined && { undo: { ...undo, insertedAt: position + order.indexOf(repeat) } }),
  } }
}

// Older scoped card sessions are free practice, unscoped ones are review queues.
export function sessionKind(s: Session) {
  return s.purpose ?? (s.mode === 'book' ? 'book' : s.scope ? 'cards' : 'review')
}

const bookTasks = ['book','cards','daily','difficult']
const sharedTasks = ['review',...sharedPurposes]

export function sessionKey(s: Session) {
  const kind = sessionKind(s)
  // Difficult-word rounds have no scope but always come from one book.
  return bookTasks.includes(kind) ? kind + ':' + (s.scope?.bookId ?? s.items[0]?.target.bookId) : kind
}

export function validTaskKey(key: string) {
  // Accept the old one-slot-per-kind keys in v1.2 backups as well.
  return sharedTasks.includes(key) || bookTasks.includes(key.split(':',1)[0])
}

export function sessionTimes(data: Data): Record<string,string> {
  const times = { ...data.taskTimes }
  const tasks = [data.session, data.paused, ...(data.savedSessions ?? [])]
  for (const kind of bookTasks) {
    if (!times[kind]) continue
    const session = tasks.find(s => s && sessionKind(s) === kind)
    // An old completion without a remaining queue has no book ID. Only
    // migrate it if the book is unambiguous, never block an unrelated book.
    if (session) times[sessionKey(session)] ??= times[kind]
    else if (data.books.length === 1) times[kind + ':' + data.books[0].id] ??= times[kind]
    delete times[kind]
  }
  if (data.session && data.sessionUpdatedAt) times[sessionKey(data.session)] ??= data.sessionUpdatedAt
  return times
}

export function canResumeSelfTest(reading: Session, cards: Session) {
  const a = reading.scope, b = cards.scope
  return !!a && !!b && sessionKind(cards) === 'cards' && a.bookId === b.bookId &&
    a.unit === b.unit && a.letter === b.letter && wordKey(a.search) === wordKey(b.search) &&
    !!a.markedOnly === !!b.markedOnly && reading.includeSupplements === cards.includeSupplements &&
    !reading.extraSenseIds?.some(id => !cards.items.some(item=>item.senseId === id))
}

export function unfinishedSessions(data: Data): Session[] {
  return [data.session, data.paused, ...(data.savedSessions ?? [])]
    .filter((s): s is Session => !!s && s.position < s.items.length)
}

export function setSessions(data: Data, sessions: Session[]): Data {
  const [session, paused, ...savedSessions] = sessions
  const { paused: _paused, savedSessions: _saved, ...rest } = data
  return { ...rest, session: session ?? null, ...(paused && { paused }),
    ...(savedSessions.length && { savedSessions }) }
}

export function activateSession(data: Data, next: Session): Data {
  if (data.session === next) return data
  const others = unfinishedSessions(data).filter(s => s.id !== next.id && sessionKey(s) !== sessionKey(next))
  return setSessions(data, [next, ...others])
}

export function removeBook(data: Data, bookId: string, now = new Date()): Data {
  const settings = { ...data.settings }
  const taskTimes = sessionTimes(data)
  const stamp = now.toISOString()
  for (const kind of bookTasks) taskTimes[kind + ':' + bookId] = stamp
  if (settings.plan?.bookId === bookId) {
    const fallback = data.books.find(b=>b.id!==bookId)
    if (fallback) settings.plan = {...settings.plan,bookId:fallback.id}
    else delete settings.plan
  }
  const sessions = [data.session, data.paused, ...(data.savedSessions ?? [])].flatMap(s => {
    if (!s || s.scope?.bookId === bookId) return []
    if (!s.items.some(i => i.target.bookId === bookId)) return [s]
    taskTimes[sessionKey(s)] = stamp
    // Keep progress in mixed review queues. Rebase undo if stopped on a missed card.
    const keep = (i: StudyItem) => i.target.bookId !== bookId
    const items = s.items.filter(keep)
    const position = s.items.slice(0, s.position).filter(keep).length
    const missed = s.viewingMiss && keep(s.items[s.position])
    const undo = missed && s.undo ? { ...s.undo, position, length: items.length } : undefined
    if (undo && s.undo?.insertedAt !== undefined) {
      undo.insertedAt = s.items.slice(0, s.undo.insertedAt).filter(keep).length
      undo.length--
    }
    return position < items.length ? [{ ...s, items, position, undo, viewingMiss: !!missed }] : []
  })
  return setSessions({ ...data, settings, books: data.books.filter(b => b.id !== bookId),
    events: data.events.filter(e => e.target.bookId !== bookId),
    taskTimes, sessionUpdatedAt: stamp }, sessions)
}

export function rateCard(data: Data, sessionId: string, position: number, rating: Rating, now = new Date(), showAnswer = false): Data {
  const session = data.session
  if (!session || session.id !== sessionId || session.position !== position || session.mode !== 'cards') return data
  const item = session.items[position]
  if (!item || session.viewingMiss) return data
  const key = targetKey(item.target)
  const previous = latestReviews(data.events).get(key)
  const { dueAt, difficulty, streak, stability } = nextReview(previous, rating, now.getTime())
  const event: ReviewEvent = {
    id: makeId(), sessionId, target: item.target, rating, occurredAt: now.toISOString(),
    dueAt, difficulty, streak, stability, ruleVersion: RULE_VERSION,
  }
  const alreadyReturned = data.events.some((entry) => entry.sessionId === sessionId && entry.rating === 'again' && targetKey(entry.target) === key)
  const insert = rating === 'again' && !alreadyReturned && position + 1 < session.items.length
  const index = Math.min(position + 5, session.items.length)
  const items = insert ? [...session.items.slice(0,index), item, ...session.items.slice(index)] : session.items
  const viewingMiss = showAnswer && rating === 'again'
  return {
    ...data, events: [...data.events, event],
    session: { ...session, items, viewingMiss, position: viewingMiss ? position : position + 1,
      undo: { eventId: event.id, position, length: session.items.length, ...(insert ? { insertedAt: index } : {}) } },
  }
}

/**
 * Optional picker: rotate the not-yet-completed part of the queue so the
 * chosen card becomes current. No event, due date or completed history is
 * invented here; rating the chosen card still goes through rateCard as usual.
 */
export function pickQueuedCard(data: Data, sessionId: string, position: number, index: number): Data {
  const session = data.session
  if (!session || session.id !== sessionId || session.mode !== 'cards' || session.position !== position || session.viewingMiss) return data
  if (!Number.isInteger(index) || index < position || index >= session.items.length) return data
  if (index === position) return data
  const remaining = rotateToFront(session.items.slice(position), index - position)
  const { undo: _oldUndo, ...withoutUndo } = session
  return {
    ...data,
    session: {
      ...withoutUndo,
      items: [...session.items.slice(0, position), ...remaining],
      viewingMiss: false,
      pickSeq: (session.pickSeq ?? 0) + 1,
    },
  }
}

export function continueAfterMiss(data: Data, id: string, position: number): Data {
  const session = data.session
  if (!session?.viewingMiss || session.id !== id || session.position !== position) return data
  return { ...data, session: { ...session, viewingMiss: false, position: position + 1 } }
}

export function undoRating(data: Data): Data {
  const session = data.session
  if (!session?.undo) return data
  const { eventId, position, length, insertedAt } = session.undo
  const items = insertedAt == null ? session.items.slice(0,length) : session.items.filter((_,i)=>i !== insertedAt)
  return {
    ...data, events: data.events.filter((event) => event.id !== eventId),
      revoked: [...(data.revoked ?? []), eventId],
    session: { ...session, position, items, viewingMiss:false, undo: undefined },
  }
}

export const ratingLabels: Record<Rating, string> = { known: '确定记得', hard: '待强化', again: '需重学' }
