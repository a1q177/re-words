import { dayKey, shiftDay } from './learning.ts'
import type { getReviewQueue, ReviewEvent } from './model.ts'

export function reviewQueues(rows: ReturnType<typeof getReviewQueue>, bookId: string, now: Date) {
  const all = bookId ? rows.filter(row => row.item.target.bookId === bookId) : rows
  const due = all.filter(row => Date.parse(row.event.dueAt) <= now.getTime()).sort((a,b) => a.recall - b.recall)
  return {
    due, again: all.filter(row => row.event.rating === 'again'),
    hard: all.filter(row => row.event.rating === 'hard'), all,
  }
}

// Today's bar includes the backlog. Use local dates even over a clock change.
export function reviewWeek(events: ReviewEvent[], now: Date) {
  const today = dayKey(now)
  const totals = new Map<string, number>()
  for (const { dueAt } of events) {
    const date = dayKey(new Date(dueAt))
    const key = date < today ? today : date
    totals.set(key, (totals.get(key) ?? 0) + 1)
  }
  return Array.from({ length:7 }, (_, i) => {
    const date = shiftDay(now, i)
    return { label:i ? (date.getMonth()+1)+'/'+date.getDate() : '今天', count:totals.get(dayKey(date)) ?? 0 }
  })
}
