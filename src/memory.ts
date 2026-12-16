import type { Rating, ReviewEvent } from './model.ts'

export const MINUTE = 60_000
export const DAY = 1440
const bound = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x))

// Power-law forgetting model. The interval is the time to the 90% planning threshold.
// The initial intervals and adjustment factors below are our own heuristics.
export function retention(elapsedMinutes: number, interval: number) {
  return 1 / Math.sqrt(1 + (1 / 0.9 ** 2 - 1) * Math.max(0, elapsedMinutes) / Math.max(1, interval))
}
export const intervalOf = (e: ReviewEvent) => Math.max(1, (Date.parse(e.dueAt) - Date.parse(e.occurredAt)) / MINUTE)
export const estimatedRecall = (e: ReviewEvent, now: number) => retention((now - Date.parse(e.occurredAt)) / MINUTE, intervalOf(e))

export function nextReview(previous: ReviewEvent | undefined, rating: Rating, now: number) {
  const prior = previous?.difficulty ?? (!previous ? 5 : previous.rating === 'again' ? 7 :
    previous.rating === 'hard' ? 6 : Math.max(2, 5 - previous.streak))
  const elapsed = previous ? Math.max(0, (now - Date.parse(previous.occurredAt)) / MINUTE) : 0
  const span = previous ? intervalOf(previous) : 0
  const early = previous && elapsed < span * .75 && rating !== 'again'
  const difficulty = bound(prior + (rating === 'again' ? 2 : early ? 0 : rating === 'hard' ? 1 : -1), 1, 10)
  const streak = rating === 'known' ? (previous?.streak ?? 0) + (early ? 0 : 1) : 0
  let minutes: number
  if (rating === 'again') {
    minutes = 10
  } else if (!previous) {
    minutes = rating === 'hard' ? 720 : 2 * DAY
  } else if (early) {
    // Recalling a just-seen answer does not earn a long interval. Keep the existing deadline.
    minutes = span - elapsed
    if (rating === 'hard') minutes = Math.min(minutes, 720)
    return { minutes, difficulty, streak, dueAt: new Date(now + minutes * MINUTE).toISOString() }
  } else {
    const challenge = bound((1 - estimatedRecall(previous, now)) / .1, .5, 1.6)
    const ease = (11 - difficulty) / 10
    if (span <= 30) {
      minutes = rating === 'hard' ? 60 : 360
    } else if (rating === 'hard') {
      // Repeated hesitation leads to shorter steps than unaided success.
      minutes = span < DAY ? span * (1.15 + .8 * ease * challenge)
        : Math.min(7 * DAY, span * (.55 + .6 * ease))
    } else {
      const growth = 1.2 + challenge * (ease * 1.5 + Math.min(5, streak) * .13)
      minutes = Math.max(span * growth, span < 360 ? 360 : DAY)
    }
  }
  const step = minutes >= DAY * 2 ? 720 : minutes >= 120 ? 60 : 1
  minutes = bound(Math.round(minutes / step) * step, 1, 180 * DAY)
  return { minutes, difficulty, streak, dueAt: new Date(now + minutes * MINUTE).toISOString() }
}

export function durationLabel(minutes: number) {
  if (minutes < 1) return '不到 1 分钟'
  if (minutes < 60) return Math.ceil(minutes) + ' 分钟'
  if (minutes < DAY) return Math.round(minutes / 60 * 10) / 10 + ' 小时'
  return Math.round(minutes / DAY * 10) / 10 + ' 天'
}

export function whenLabel(iso: string, now: Date) {
  const when = new Date(iso)
  const nextDay = new Date(now)
  nextDay.setDate(now.getDate() + 1)
  const day = now.toDateString() === when.toDateString() ? '今天' : nextDay.toDateString() === when.toDateString() ? '明天' :
    (when.getMonth()+1) + '月' + when.getDate() + '日'
  return day + ' ' + [when.getHours(), when.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':')
}
