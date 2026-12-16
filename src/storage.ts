import type { Book, Data, ReviewEvent, Session, Settings } from './model.ts'
import { makeInitialData } from './demo.ts'
import { readBackup } from './backup.ts'
import { applyPack } from './pack.ts'

type Metadata = { key: 'app'; session: Session | null; settings: Settings }
let databasePromise: Promise<IDBDatabase> | undefined

function database() {
  databasePromise ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(location.protocol === 'file:' ? 'ci-ye-personal-v1' : 'ci-ye-vocabulary', 1)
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

export async function loadData(): Promise<Data> {
  const db = await database()
  const transaction = db.transaction(['books', 'reviews', 'meta'], 'readonly')
  const [books, events, metadata] = await Promise.all([
    result<Book[]>(transaction.objectStore('books').getAll()),
    result<ReviewEvent[]>(transaction.objectStore('reviews').getAll()),
    result<Metadata | undefined>(transaction.objectStore('meta').get('app')),
  ])
  books.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  events.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
  const saved = metadata && { books, events, session: metadata.session, settings: metadata.settings }
  const pack = document.getElementById('local-book')?.textContent
  const previous = saved?.settings.packRevision === 1 && document.getElementById('previous-book')?.textContent
  const data = pack ? applyPack(saved, readBackup(pack), previous ? readBackup(previous) : undefined) : saved ?? makeInitialData()
  if (data !== saved) await saveData(data, saved)
  return data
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

export async function saveData(next: Data, previous?: Data): Promise<void> {
  const db = await database()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(['books', 'reviews', 'meta'], 'readwrite')
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error ?? new Error('本地保存失败'))
    transaction.onerror = () => reject(transaction.error)
    try {
      saveRecords(transaction.objectStore('books'), next.books, previous?.books)
      saveRecords(transaction.objectStore('reviews'), next.events, previous?.events)
      transaction.objectStore('meta').put({ key: 'app', session: next.session, settings: next.settings } satisfies Metadata)
    } catch (error) {
      transaction.abort()
      reject(error)
    }
  })
}
