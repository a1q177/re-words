import { upgradeCet } from './cetResources.ts'
import type { Book, Data, ReviewEvent, Session, Settings } from './model.ts'
import { compareReviews, makeId } from './model.ts'
import { readBackup, validateData } from './backup.ts'
import { applyPack, collegeId, textbookBId, upgradeHints } from './pack.ts'
import previousHintsUrl from './oldHints.json?url'
import catalogUrl from './college.json?url'
import textbookBUrl from './textbookB.json?url'

const templates = new Map<string, Book>()
export async function loadCollegeBook(id: typeof collegeId | typeof textbookBId = collegeId): Promise<Book> {
  const cached = templates.get(id)
  if (cached) return cached
  let text = id === collegeId ? document.getElementById('local-book')?.textContent : undefined
  if (!text) {
    const res = await fetch(id === collegeId ? catalogUrl : textbookBUrl)
    if (!res.ok) throw new Error('词书下载失败')
    text = await res.text()
  }
  const { books } = readBackup(text)
  if (books.length !== 1 || books[0].id !== id || !books[0].entries.length) throw new Error('词书不完整')
  templates.set(id, books[0])
  return books[0]
}

type Metadata = { key: 'app'; session: Session | null; paused?: Session | null; savedSessions?: Session[]; settings: Settings; revision?: string; revoked?: string[]; sessionUpdatedAt?: string; taskTimes?: Data['taskTimes'] }
let revision: string | undefined
export const backupChanges = new EventTarget()
export type Guard = '删除前' | '合并前' | '恢复前' | '编辑前' | '升级前'
export type Snapshot = { id: string; time: string; reason: Guard | '每日备份'; books: number; reviews: number; split?: boolean }
let databasePromise: Promise<IDBDatabase> | undefined

function database() {
  databasePromise ??= new Promise((resolve, reject) => {
    const offlineName = document.documentElement.dataset.edition === 'reader' ? 'ci-ye-reader-v1' : 'ci-ye-personal-v1'
    const request = indexedDB.open(location.protocol === 'file:' ? offlineName : 'ci-ye-vocabulary', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('books', { keyPath: 'id' })
      request.result.createObjectStore('reviews', { keyPath: 'id' })
      request.result.createObjectStore('meta', { keyPath: 'key' })
    }
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close()
      resolve(request.result)
    }
    request.onerror = () => reject(request.error ?? new Error('无法打开浏览器词书库'))
    request.onblocked = () => reject(new Error('请关闭同一网站的其他标签页，再重试'))
  })
  return databasePromise
}

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function loadData(onWarning?: (message: string) => void): Promise<{data: Data; firstVisit: boolean}> {
  const db = await database()
  const transaction = db.transaction(['books', 'reviews', 'meta'], 'readonly')
  const [books, events, metadata] = await Promise.all([
    result<Book[]>(transaction.objectStore('books').getAll()),
    result<ReviewEvent[]>(transaction.objectStore('reviews').getAll()),
    result<Metadata | undefined>(transaction.objectStore('meta').get('app')),
  ])
  books.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  events.sort(compareReviews)
  revision = metadata?.revision
  const saved = metadata && { books, events, session: metadata.session, settings: metadata.settings,
    ...(metadata.paused ? { paused: metadata.paused } : {}),
    ...(metadata.savedSessions?.length ? {savedSessions:metadata.savedSessions} : {}),
    revoked: metadata.revoked, taskTimes: metadata.taskTimes, sessionUpdatedAt: metadata.sessionUpdatedAt }
  let data: Data = saved ?? { books: [], events: [], session: null, settings: { mask: false, mnemonics: true } }
  // Only migrate an installed first edition. New and previously deleted books stay opt-in.
  if (saved && (saved.settings.packRevision ?? 0) < 2 && books.some(book => book.id === collegeId)) {
    const pack = document.getElementById('local-book')?.textContent
    const previous = document.getElementById('previous-book')?.textContent
    if (pack) data = applyPack(saved, readBackup(pack), previous ? readBackup(previous) : undefined)
  }
  if (!data.session && data.paused) {
    const {paused,...rest} = data
    data = {...rest,session:paused}
  }
  if (saved && location.protocol !== 'file:' && (data.settings.packRevision ?? 0) < 3 && books.some(b=>b.id===collegeId)) {
    try {
      const [book, response] = await Promise.all([loadCollegeBook(),fetch(previousHintsUrl)])
      if (!response.ok) throw new Error()
      data = upgradeHints(data,book,await response.json())
    } catch { onWarning?.('谐音更新暂不可用，已保留原词书，下次打开时会重试。') }
  }
  data = await upgradeCet(data, onWarning)
  if (data !== saved || !revision) {
    try { await saveData(data, saved, data !== saved && saved ? '升级前' : undefined) }
    catch (e) {
      // A failed first checkpoint must not lock the user out of exporting existing records.
      if (!saved) throw e
      onWarning?.('未能创建升级备份，已打开原有进度。请先导出备份，再检查存储空间和其他标签页。')
      return {data:saved, firstVisit:false}
    }
  }
  // An existing library can be empty after the user removes their last book.
  return {data, firstVisit: !saved}
}

function saveRecords<T extends { id: string }>(store: IDBObjectStore, next: T[], previous?: T[]) {
  if (next === previous) return
  if (!previous) {
    store.clear()
    for (const record of next) store.put(record)
    return
  }
  const old = new Map(previous.map((record) => [record.id, record]))
  for (const record of next) {
    if (old.get(record.id) !== record) store.put(record)
    old.delete(record.id)
  }
  for (const id of old.keys()) store.delete(id)
}

export async function snapshots(): Promise<Snapshot[]> {
  const db = await database()
  const index = await result(db.transaction('meta').objectStore('meta').get('backups'))
  return index?.rows ?? []
}

export async function openSnapshot(id: string): Promise<Data> {
  const db = await database()
  const store = db.transaction('meta').objectStore('meta')
  const [record, books] = await Promise.all([result(store.get(id)),result(store.get(id+'-books'))])
  if (!record?.data) throw new Error('备份已更新，请重新打开列表。')
  return validateData(record.split ? {...record.data, books:books?.value} : record.data)
}

function checkpoint(store: IDBObjectStore, rows: Snapshot[], next: Data, previous?: Data, guard?: Guard, rewrite = false) {
  const now = new Date()
  const day = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
  const fresh: Snapshot[] = []
  function add(data: Data, id: string, reason: Snapshot['reason']) {
    fresh.push({ id, reason, time: now.toISOString(), books: data.books.length, reviews: data.events.length })
    if (reason === '每日备份') {
      // A rating changes history, not the several thousand entries in a CET book.
      // Reuse this day's snapshot of books, within the very same IDB transaction.
      if (rewrite || previous?.books !== data.books || !rows.some(row=>row.id===id && row.split)) {
        store.put({ key:id+'-books', value:data.books })
      }
      fresh[0].split = true
      store.put({ key:id, split:true, data:{ ...data, books:undefined } })
    } else store.put({ key:id, data })
  }
  if (next.books.length || next.events.length) add(next, 'day-' + day, '每日备份')
  if (guard && previous && (previous.books.length || previous.events.length)) add(previous, 'guard-' + makeId(), guard)
  let days = 0, guards = 0
  const kept = [...fresh, ...rows.filter(row => !fresh.some(item => item.id === row.id))].filter(row => {
    const keep = row.reason === '每日备份' ? ++days <= 7 : ++guards <= 4
    if (!keep) { store.delete(row.id); if (row.split) store.delete(row.id+'-books') }
    return keep
  })
  store.put({ key: 'backups', rows: kept })
}

// One atomic transaction for the progress, its recovery point and the list shown in Settings.
export async function saveData(next: Data, previous?: Data, guard?: Guard, rewrite = false): Promise<void> {
  const db = await database()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(['books', 'reviews', 'meta'], 'readwrite')
    const id = makeId()
    transaction.oncomplete = () => {
      revision = id
      resolve()
      backupChanges.dispatchEvent(new Event('saved'))
    }
    transaction.onabort = () => reject(transaction.error ?? new Error('本地保存失败'))
    transaction.onerror = () => reject(transaction.error)
    const store = transaction.objectStore('meta')
    const current = store.get('app')
    const index = store.get('backups')
    index.onsuccess = () => {
      try {
        if (current.result?.revision !== revision) throw new Error('其他标签页已更新记录。请先导出本页备份，刷新后再合并。')
        saveRecords(transaction.objectStore('books'), next.books, rewrite ? undefined : previous?.books)
        saveRecords(transaction.objectStore('reviews'), next.events, rewrite ? undefined : previous?.events)
        store.put({ key: 'app', revision: id, session: next.session, paused: next.paused ?? null, savedSessions: next.savedSessions, settings: next.settings, revoked: next.revoked,
          taskTimes: next.taskTimes, sessionUpdatedAt: next.sessionUpdatedAt } satisfies Metadata)
        checkpoint(store, index.result?.rows ?? [], next, previous, guard, rewrite)
      } catch (error) {
        transaction.abort()
        reject(error)
      }
    }
  })
}
