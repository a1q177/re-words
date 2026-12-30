import { upgradeCet } from './cetResources.ts'
import type { Book, Data, ReviewEvent, Session, Settings } from './model.ts'
import { compareReviews, makeId } from './model.ts'
import { readBackup } from './backup.ts'
import { checkpoint, chunkPrefix, readCheckpoint, sharedPrefix } from './checkpoint.ts'
import type { DayCache, Guard, Snapshot } from './checkpoint.ts'
export type { Guard, Snapshot } from './checkpoint.ts'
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
let committedDay: DayCache | undefined
let databasePromise: Promise<IDBDatabase> | undefined

function database() {
  if (databasePromise) return databasePromise
  let promise: Promise<IDBDatabase> | undefined
  promise = new Promise((resolve, reject) => {
    const offlineName = document.documentElement.dataset.edition === 'reader' ? 'ci-ye-reader-v1' : 'ci-ye-personal-v1'
    const request = indexedDB.open(location.protocol === 'file:' ? offlineName : 'ci-ye-vocabulary', 1)
    let settled = false
    const reset = () => { if (promise && databasePromise === promise) databasePromise = undefined }
    const fail = (error: Error) => {
      if (settled) return
      settled = true
      reset()
      reject(error)
    }
    request.onupgradeneeded = () => {
      request.result.createObjectStore('books', { keyPath: 'id' })
      request.result.createObjectStore('reviews', { keyPath: 'id' })
      request.result.createObjectStore('meta', { keyPath: 'key' })
    }
    request.onsuccess = () => {
      const db = request.result
      if (settled) { db.close(); return }
      settled = true
      db.onversionchange = () => { db.close(); reset() }
      db.onclose = reset
      resolve(db)
    }
    request.onerror = () => fail(request.error ?? new Error('无法打开浏览器词书库'))
    request.onblocked = () => fail(new Error('请关闭同一网站的其他标签页，再重试'))
  })
  databasePromise = promise
  return promise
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
  committedDay = undefined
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
  // Appending or undoing the latest rating needs no full-history Map.
  const start = sharedPrefix(previous, next)
  const old = new Map<string, T>()
  for (let i = start; i < previous.length; i++) old.set(previous[i].id, previous[i])
  for (let i = start; i < next.length; i++) {
    const record = next[i]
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
  const prefix = chunkPrefix(id)
  const [record, books, chunks] = await Promise.all([
    result(store.get(id)), result(store.get(id + '-books')),
    result(store.getAll(IDBKeyRange.bound(prefix, prefix + '\uffff'))),
  ])
  return readCheckpoint(record, books?.value, chunks)
}

// One atomic transaction for the progress, its recovery point and the list shown in Settings.
export async function saveData(next: Data, previous?: Data, guard?: Guard, rewrite = false): Promise<void> {
  const db = await database()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(['books', 'reviews', 'meta'], 'readwrite')
    const id = makeId()
    let pendingDay: DayCache | undefined
    transaction.oncomplete = () => {
      committedDay = pendingDay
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
        pendingDay = checkpoint(store, index.result?.rows ?? [], next, previous, guard, rewrite ? undefined : committedDay)
      } catch (error) {
        transaction.abort()
        reject(error)
      }
    }
  })
}
