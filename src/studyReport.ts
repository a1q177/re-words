import { dayKey, shiftDay } from './learning.ts'
import { wordKey } from './model.ts'
import type { Book, ReviewEvent } from './model.ts'

type Totals = { fresh: number; known: number; attempts: number }
const empty = (): Totals => ({ fresh: 0, known: 0, attempts: 0 })
export type DailyHistory = Map<string, Totals>

// One first exposure per spelling, including answers on a sense card. An
// imported history need not be ordered, and the local day may differ from UTC.
export function dailyHistory(book: Book, events: ReviewEvent[]): DailyHistory {
  const senses = new Map<string, string>()
  const words = new Set<string>()
  for (const entry of book.entries) {
    const key = wordKey(entry.word)
    words.add(key)
    for (const sense of entry.senses) senses.set(sense.id, key)
  }
  const history: DailyHistory = new Map()
  const first = new Map<string, string>()
  for (const event of events) {
    const { target } = event
    if (target.bookId !== book.id) continue
    const key = target.kind === 'sense' ? senses.get(target.id) : target.id
    if (!key || !words.has(key)) continue
    const date = dayKey(new Date(event.occurredAt))
    const row = history.get(date) ?? empty()
    row.attempts++
    if (event.rating === 'known') row.known++
    history.set(date, row)
    if (!first.has(key) || date < first.get(key)!) first.set(key, date)
  }
  for (const date of first.values()) history.get(date)!.fresh++
  return history
}

export function periodReport(history: DailyHistory, now: Date, length: 7 | 30) {
  function totals(offset: number, span: number) {
    const counts = empty()
    let days = 0
    for (let i = offset; i < offset + span; i++) {
      const row = history.get(dayKey(shiftDay(now, i)))
      if (!row) continue
      days++
      counts.attempts += row.attempts
      counts.fresh += row.fresh
      counts.known += row.known
    }
    return { ...counts, days,
      from: dayKey(shiftDay(now, offset)), to: dayKey(shiftDay(now, offset + span - 1)),
      rate: counts.attempts ? Math.round(100 * counts.known / counts.attempts) : undefined,
    }
  }
  const span = length === 7 ? 1 : 5
  const series = Array.from({length: length / span}, (_, i) => totals(1 - length + i * span, span))
  return { current: totals(1 - length, length), previous: totals(1 - length * 2, length), series }
}

// UTC midnights of date-only strings measure calendar days across DST. The
// exam itself is excluded, and today's already learned words use today's quota.
export function examProjection(today: string, exam: string, limit: number, fresh: number, unseen: number) {
  if (!/^\d{4}-\d\d-\d\d$/.test(exam) || !Number.isFinite(Date.parse(exam)) ||
    new Date(exam).toISOString().slice(0, 10) !== exam || exam <= today) return
  const days = (Date.parse(exam) - Date.parse(today)) / 86400000
  const capacity = Math.max(0, limit - fresh) + (days - 1) * limit
  const extra = Math.min(unseen, capacity)
  return { days, extra, left: unseen - extra }
}
