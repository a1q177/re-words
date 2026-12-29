import { validateData } from './backup.ts'
import { makeId } from './model.ts'
import type { Book, Data, ReviewEvent } from './model.ts'

export type Guard = '删除前' | '合并前' | '恢复前' | '编辑前' | '升级前'
export type Snapshot = {
  id: string; time: string; reason: Guard | '每日备份'; books: number; reviews: number
  split?: boolean; chunks?: number
}
export type DayCache = Pick<Data, 'books' | 'events'> & { id: string }
type Store = { put(record: { key: string; [key: string]: unknown }): unknown; delete(key: string): unknown }
type Header = { key: string; split?: boolean; reviews?: number; data: Partial<Data> }
type Chunk = { key: string; value: ReviewEvent[] }

const chunkSize = 256
export const chunkPrefix = (id: string) => id + '-events-'
// getAll returns keys in ascending order, including when the index reaches 10.
const chunkKey = (id: string, index: number) => chunkPrefix(id) + String(index).padStart(10, '0')

export function sharedPrefix<T>(left: T[], right: T[]) {
  if (left === right) return left.length
  const limit = Math.min(left.length, right.length)
  let index = 0
  while (index < limit && left[index] === right[index]) index++
  return index
}

export function readCheckpoint(header: Header | undefined, books: Book[] | undefined, chunks: Chunk[]): Data {
  if (!header?.data) throw new Error('备份已更新，请重新打开列表。')
  // Old guard snapshots contain all data. The previous daily format only split out books.
  const data = header.split ? { ...header.data, books } : header.data
  if (header.reviews !== undefined) {
    const events = chunks.flatMap(chunk => chunk.value)
    if (events.length !== header.reviews || chunks.some((chunk, i) => chunk.key !== chunkKey(header.key, i))) {
      throw new Error('备份中的学习记录不完整。')
    }
    data.events = events
  }
  return validateData(data)
}

function removeChunks(store: Store, row: Snapshot, from = 0) {
  for (let i = from; i < (row.chunks ?? 0); i++) store.delete(chunkKey(row.id, i))
}

// All writes, including pruning, run inside the caller's IndexedDB transaction.
// Only reuse arrays from a committed checkpoint in this tab. A reload can reorder
// reviews with equal timestamps, so its first write builds the day from scratch.
export function checkpoint(store: Store, rows: Snapshot[], next: Data, previous?: Data, guard?: Guard,
  committed?: DayCache, now = new Date()): DayCache | undefined {
  const time = now.toISOString()
  const fresh: Snapshot[] = []
  let day: DayCache | undefined
  if (next.books.length || next.events.length) {
    const id = 'day-' + new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
    const old = rows.find(row => row.id === id)
    const base = committed?.id === id && old?.chunks !== undefined && old.reviews === committed.events.length
      ? committed : undefined
    const { books, events, ...data } = next
    const chunks = Math.ceil(events.length / chunkSize)
    if (base?.books !== books) store.put({ key: id + '-books', value: books })
    if (base?.events !== events) {
      // Most ratings append to the tail. Undo, merges and edits may change
      // earlier positions, in which case rewrite from the first affected block.
      const start = base ? sharedPrefix(base.events, events) : 0
      for (let i = Math.floor(start / chunkSize); i < chunks; i++) {
        store.put({ key: chunkKey(id, i), value: events.slice(i * chunkSize, (i + 1) * chunkSize) })
      }
      if (old) removeChunks(store, old, chunks)
    }
    store.put({ key: id, split: true, reviews: events.length, data })
    fresh.push({ id, time, reason: '每日备份', books: books.length, reviews: events.length, split: true, chunks })
    day = { id, books, events }
  }
  if (guard && previous && (previous.books.length || previous.events.length)) {
    const id = 'guard-' + makeId()
    fresh.push({ id, time, reason: guard, books: previous.books.length, reviews: previous.events.length })
    store.put({ key: id, data: previous })
  }
  let days = 0, guards = 0
  const kept = [...fresh, ...rows.filter(row => !fresh.some(item => item.id === row.id))].filter(row => {
    const keep = row.reason === '每日备份' ? ++days <= 7 : ++guards <= 4
    if (!keep) {
      store.delete(row.id)
      if (row.split) store.delete(row.id + '-books')
      removeChunks(store, row)
    }
    return keep
  })
  store.put({ key: 'backups', rows: kept })
  return day
}
