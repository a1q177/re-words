import type { Data } from './model.ts'
import { recall, remember } from './preferences.ts'

const week = 7 * 24 * 60 * 60 * 1000

export function backupDue(data: Data, now = Date.now(), lastExport = recall('last-export')) {
  if (!data.books.length) return false
  const since = Date.parse(lastExport) || data.books.reduce((first, book) => Math.min(first, Date.parse(book.createdAt)), now)
  return now - since >= week
}

export function lastSync() {
  const pair = recall('last-pair')
  const file = recall('last-file-merge')
  return file > pair ? { at:file, label:'上次文件合并' } : { at:pair, label:'上次扫码成功' }
}

export function markSync(method: 'pair' | 'file') {
  remember(method === 'pair' ? 'last-pair' : 'last-file-merge',new Date().toISOString())
}

export function ratingsSince(data: Data, iso: string) {
  const at = Date.parse(iso)
  return data.events.filter(event => Date.parse(event.occurredAt) > at).length
}
