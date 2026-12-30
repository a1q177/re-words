import { coverColors, RATINGS, sessionKey, sharedPurposes, validTaskKey, wordKey } from './model.ts'
import type { Data } from './model.ts'
import { DAY, MAX_INTERVAL_DAYS } from './memory.ts'
import { isExamDate } from './examPlan.ts'

type RecordValue = Record<string, unknown>
const record = (value: unknown): value is RecordValue => typeof value === 'object' && value !== null && !Array.isArray(value)
const str = (value: unknown): value is string => typeof value === 'string'
const timestamp = (value: unknown) => str(value) && Number.isFinite(Date.parse(value))
const integer = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(str)
const fields = (value: RecordValue, names: string[]) => names.every((name) => str(value[name]))
const optional = (value: unknown, validate: (value: unknown) => boolean) => value === undefined || validate(value)

function checkSense(value: unknown) {
  return record(value) && fields(value, ['id', 'pos', 'zh', 'en', 'ipa', 'mnemonic']) &&
    optional(value.soundHint, str) && (value.origin === 'book' || value.origin === 'supplement') &&
    Array.isArray(value.examples) && value.examples.every((item) => record(item) && fields(item, ['en', 'zh', 'source'])) &&
    Array.isArray(value.evidence) && value.evidence.every((item) =>
      record(item) && ['四级', '六级', '考研'].some((exam) => exam === item.exam) &&
      str(item.source) && Boolean(item.source.trim()) && optional(item.metric, str) &&
      optional(item.period, str) && optional(item.count, (n) => integer(n) && Boolean(item.metric && item.period)))
}

function checkEntry(value: unknown) {
  return record(value) && fields(value, ['id', 'word', 'chapter']) && strings(value.flags) &&
    optional(value.mark, mark => record(mark) && typeof mark.star === 'boolean' &&
      str(mark.color) && ['', 'mint', 'gold', 'rose'].includes(mark.color) && str(mark.note) && timestamp(mark.changed) &&
      optional(mark.times, times => record(times) && Object.entries(times).every(([key,at]) =>
        ['star','color','note'].includes(key) && timestamp(at)))) &&
    Array.isArray(value.senses) && value.senses.length > 0 && value.senses.every(checkSense) &&
    optional(value.source, (source) => record(source) && fields(source, ['name', 'raw']) &&
      integer(source.line) && source.line > 0)
}

function checkBook(value: unknown) {
  return record(value) && fields(value, ['id', 'title']) && timestamp(value.createdAt) &&
    optional(value.cover, c => record(c) && timestamp(c.changed) &&
      optional(c.color, color => coverColors.some(item => item === color)) &&
      optional(c.label, text => str(text) && Array.from(text).length <= 4) &&
      optional(c.image, url => str(url) && url.length <= 160000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(url))) &&
    optional(value.cetRevision, integer) && optional(value.demo, (demo) => typeof demo === 'boolean') &&
    Array.isArray(value.entries) && value.entries.every(checkEntry)
}

function checkTarget(value: unknown) {
  return record(value) && fields(value, ['bookId', 'id']) && (value.kind === 'word' || value.kind === 'sense')
}

function checkSession(value: unknown) {
  return value === null || (record(value) && fields(value, ['id', 'title']) &&
    (value.mode === 'book' || value.mode === 'cards') && (value.cardStyle === 'word' || value.cardStyle === 'example') &&
    optional(value.purpose, p => value.mode === 'cards' && (p === 'daily' || p === 'difficult' || sharedPurposes.some(kind => p === kind))) &&
    typeof value.includeSupplements === 'boolean' && Array.isArray(value.items) && value.items.length > 0 &&
    value.items.every((item) => record(item) && checkTarget(item.target) && strings(item.entryIds) &&
      item.entryIds.length > 0 && optional(item.senseId, str)) &&
    integer(value.position) && value.position <= value.items.length &&
    optional(value.extraSenseIds, strings) &&
    optional(value.scope, (scope) => record(scope) && fields(scope, ['bookId', 'unit', 'letter', 'search']) &&
      optional(scope.markedOnly, value => typeof value === 'boolean') &&
      (scope.cetMode === undefined ? scope.cetWords === undefined :
        (scope.cetMode === 'extra' || scope.cetMode === 'unmastered' || scope.cetMode === 'weak') &&
        strings(scope.cetWords))) &&
    optional(value.shuffled, (flag) => typeof flag === 'boolean') &&
    optional(value.viewingMiss, (flag) => typeof flag === 'boolean') &&
    optional(value.pickSeq, integer) &&
    optional(value.undo, (undo) => record(undo) && str(undo.eventId) && integer(undo.length) && integer(undo.position) && optional(undo.insertedAt, integer)))
}

function checkData(value: unknown): value is Data {
  if (!record(value) || !Array.isArray(value.books) || !value.books.every(checkBook) || !Array.isArray(value.events) ||
    !value.events.every((event) => record(event) && fields(event, ['id', 'sessionId']) && checkTarget(event.target) &&
      RATINGS.some((rating) => rating === event.rating) && timestamp(event.occurredAt) && timestamp(event.dueAt) &&
      (event.ruleVersion === 1 ||
        (event.ruleVersion === 2 && integer(event.difficulty) && event.difficulty >= 1 && event.difficulty <= 10) ||
        (event.ruleVersion === 3 && typeof event.difficulty === 'number' && Number.isFinite(event.difficulty) &&
          event.difficulty >= 1 && event.difficulty <= 10 && typeof event.stability === 'number' &&
          Number.isFinite(event.stability) && event.stability > 0 && event.stability <= MAX_INTERVAL_DAYS * DAY)) &&
      integer(event.streak)) ||
    !optional(value.revoked, strings) || !optional(value.sessionUpdatedAt, timestamp) ||
    !optional(value.taskTimes, times => record(times) && Object.entries(times).every(([kind,at]) =>
      validTaskKey(kind) && timestamp(at))) ||
    !optional(value.savedSessions, v => Array.isArray(v) && v.every(s => !!s && checkSession(s))) ||
    !checkSession(value.session) || !optional(value.paused, (paused) => checkSession(paused) && paused !== null) || !record(value.settings) ||
    typeof value.settings.mask !== 'boolean' || typeof value.settings.mnemonics !== 'boolean' ||
    !optional(value.settings.touchpad, v => v === 'off' || v === 'natural' || v === 'reverse') ||
    !optional(value.settings.plan, p => record(p) && str(p.bookId) && integer(p.limit) && p.limit >= 1 && p.limit <= 100 &&
      typeof p.adaptive === 'boolean' && optional(p.shuffle, flag => typeof flag === 'boolean') &&
      optional(p.examDate, isExamDate)) ||
    !optional(value.settings.packRevision, integer)) return false

  const data = value as unknown as Data
  const books = new Map(data.books.map((book) => [book.id, {
    entries: new Map(book.entries.map((entry) => [entry.id, new Set(entry.senses.map((sense) => sense.id))])),
    words: new Set(book.entries.map((entry) => wordKey(entry.word))),
    senses: new Set(book.entries.flatMap((entry) => entry.senses.map((sense) => sense.id))),
  }]))
  const entries = data.books.flatMap((book) => book.entries)
  const senses = entries.flatMap((entry) => entry.senses)
  const events = new Set(data.events.map(({ id }) => id))
  const sessions = data.session ? [data.session, ...(data.paused ? [data.paused] : []), ...(data.savedSessions ?? [])] : []
  return books.size === data.books.length && new Set(entries.map(({ id }) => id)).size === entries.length &&
    new Set(senses.map(({ id }) => id)).size === senses.length && events.size === data.events.length &&
    !data.revoked?.some(id => events.has(id)) &&
    data.events.every((event) => {
      const book = books.get(event.target.bookId)
      return !!book && (event.target.kind === 'word' ? book.words.has(event.target.id) : book.senses.has(event.target.id))
    }) &&
    (!data.savedSessions || (!!data.session && !!data.paused)) &&
    new Set(sessions.map(s => s.id)).size === sessions.length &&
    new Set(sessions.map(sessionKey)).size === sessions.length &&
    (!data.paused || (!!data.session && data.paused.id !== data.session.id)) &&
    sessions.every((session) => (!session.scope || books.has(session.scope.bookId)) &&
      session.items.every((item) => {
        const book = books.get(item.target.bookId)
        if (!book) return false
        const senseId = item.senseId
        return item.entryIds.every((id) => book.entries.has(id)) &&
          (senseId === undefined || item.entryIds.some((id) => book.entries.get(id)?.has(senseId)))
      }) &&
      (!session.viewingMiss || (session.position < session.items.length && session.mode === 'cards' && !!session.undo &&
        data.events.some(event=>event.id===session.undo?.eventId && event.sessionId===session.id && event.rating==='again'))) &&
      (!session.undo || (events.has(session.undo.eventId) && session.undo.position < session.undo.length &&
        (session.undo.insertedAt === undefined || (session.undo.insertedAt > session.undo.position &&
          session.undo.insertedAt < session.items.length && session.items.length === session.undo.length + 1)) &&
        session.undo.length <= session.items.length && session.undo.position + (session.viewingMiss ? 0 : 1) === session.position)))
}

export function readImport(raw: string) {
  let parsed: unknown
  try { parsed = JSON.parse(raw.replace(/^\uFEFF/, '')) }
  catch { throw new Error('文件不是有效的 JSON 备份。当前数据保持原样。') }
  if (!record(parsed) || parsed.format !== 'ci-ye-backup' || parsed.version !== 1 || !checkData(parsed.data)) {
    throw new Error('不支持的备份格式，或文件中的数据不完整。当前数据保持原样。')
  }
  // Early sync files shared the backup envelope but omitted exportedAt,
  // raw lines and personal settings. Avoid offering a destructive restore.
  const { settings, books } = parsed.data
  const legacySync = !parsed.exportedAt && settings.mask === false && settings.mnemonics === true &&
    Object.keys(settings).every(key => ['mask','mnemonics','packRevision'].includes(key)) &&
    books.every(book => book.entries.every(entry => !entry.source))
  return { data:parsed.data, sync:parsed.purpose === 'sync' || legacySync }
}

export function readBackup(raw: string): Data {
  return readImport(raw).data
}

export function writeBackup(data: Data) {
  // Keep the same JSON envelope. Indentation alone more than doubled large TXT backups.
  return JSON.stringify({ format: 'ci-ye-backup', version: 1, exportedAt: new Date().toISOString(), data })
}

export function validateData(data: unknown) {
  if (!checkData(data)) throw new Error('记录互相冲突，无法安全合并。请分别导出两端备份。')
  return data
}
