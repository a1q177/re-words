import type { Rating, ReviewEvent } from './model.ts'

export const MINUTE = 60_000
export const DAY = 1440
export const RULE_VERSION = 3 as const
export const TARGET_RETENTION = .9
export const MAX_INTERVAL_DAYS = 180
const MAX_STABILITY_DAYS = MAX_INTERVAL_DAYS
const MIN_STABILITY_DAYS = .001
const bound = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x))
const roundTo = (x: number, digits: number) => Math.round(x * 10 ** digits) / 10 ** digits

// FSRS-6 default weights (MIT, https://github.com/open-spaced-repetition/ts-fsrs).
// We use three grades: again = 1, hard = 2, known = 3 (FSRS "Good"; no Easy button).
// The weights are a general starting point, not fitted to one person's review history.
const W = [
  .212, 1.2931, 2.3065, 8.2956, 6.4133, .8334, 3.0194, .001, 1.8722, .1666, .796,
  1.4835, .0614, .2629, 1.6483, .6014, 1.8729, .5425, .0912, .0658, .1542,
] as const
const DECAY = -W[20]
const FACTOR = Math.pow(TARGET_RETENTION, 1 / DECAY) - 1

const GRADE: Record<Rating, 1 | 2 | 3> = { again: 1, hard: 2, known: 3 }

// FSRS-6 power-law forgetting curve. stability is the time (in the same unit as
// elapsed) at which recall reaches the 90% planning threshold.
export function retention(elapsedMinutes: number, stability: number) {
  return Math.pow(1 + FACTOR * Math.max(0, elapsedMinutes) / Math.max(1, stability), DECAY)
}

export const intervalOf = (e: ReviewEvent) => Math.max(1, (Date.parse(e.dueAt) - Date.parse(e.occurredAt)) / MINUTE)

export type MemoryState = { stability: number; difficulty: number }

// v3 stores its memory state on the event. Older events only have their scheduled
// gap and difficulty; derive an equivalent starting state without changing them.
export function memoryOf(e: ReviewEvent): MemoryState {
  if (e.ruleVersion === 3 && typeof e.stability === 'number' && Number.isFinite(e.stability)) {
    return { stability: e.stability, difficulty: e.difficulty ?? 5 }
  }
  const gap = intervalOf(e)
  const difficulty = e.difficulty ?? (e.rating === 'again' ? 7 : e.rating === 'hard' ? 6 : Math.max(2, 5 - e.streak))
  return { stability: e.rating === 'again' ? Math.max(gap, W[0] * DAY) : gap, difficulty }
}

export const estimatedRecall = (e: ReviewEvent, now: number) =>
  retention((now - Date.parse(e.occurredAt)) / MINUTE, memoryOf(e).stability)

function initialDifficulty(g: 1 | 2 | 3) {
  return bound(W[4] - Math.exp((g - 1) * W[5]) + 1, 1, 10)
}

function nextDifficulty(d: number, g: 1 | 2 | 3) {
  // FSRS-6: linear damping + a tiny mean reversion toward the initial Easy difficulty.
  const delta = -W[6] * (g - 3)
  const damped = delta * (10 - d) / 9
  const easyInit = W[4] - Math.exp(3 * W[5]) + 1
  return bound(W[7] * easyInit + (1 - W[7]) * (d + damped), 1, 10)
}

function recallStability(d: number, s: number, r: number, g: 1 | 2 | 3) {
  const hardPenalty = g === 2 ? W[15] : 1
  const next = s * (1 + Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) *
    (Math.exp((1 - r) * W[10]) - 1) * hardPenalty)
  return bound(next, MIN_STABILITY_DAYS, MAX_STABILITY_DAYS)
}

function forgetStability(d: number, s: number, r: number) {
  const next = W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp((1 - r) * W[14])
  return bound(next, MIN_STABILITY_DAYS, MAX_STABILITY_DAYS)
}

// Readable intervals: minutes, then 5/15-minute steps, hours, and half-days.
function roundedInterval(minutes: number) {
  const step = minutes >= 2 * DAY ? 720 : minutes >= DAY ? 60 : minutes >= 60 ? 15 : minutes >= 15 ? 5 : 1
  return bound(Math.round(minutes / step) * step, 1, MAX_INTERVAL_DAYS * DAY)
}

export function nextReview(previous: ReviewEvent | undefined, rating: Rating, now: number) {
  const grade = GRADE[rating]
  if (!previous) {
    const stability = roundTo(W[grade - 1] * DAY, 3)
    const difficulty = roundTo(initialDifficulty(grade), 4)
    const minutes = grade === 1 ? 10 : roundedInterval(stability)
    return { minutes, difficulty, stability, streak: rating === 'known' ? 1 : 0, dueAt: new Date(now + minutes * MINUTE).toISOString() }
  }

  const span = intervalOf(previous)
  const elapsed = Math.max(0, (now - Date.parse(previous.occurredAt)) / MINUTE)
  const prior = memoryOf(previous)
  if (rating !== 'again' && elapsed < span * .75) {
    // Recalling a just-seen answer does not earn a longer interval. Keep the existing deadline and state.
    return {
      minutes: Math.max(1, span - elapsed), difficulty: roundTo(prior.difficulty, 4),
      stability: roundTo(prior.stability, 3), streak: rating === 'known' ? (previous.streak ?? 0) : 0, dueAt: previous.dueAt,
    }
  }

  const s = prior.stability / DAY
  const r = retention(elapsed, prior.stability)
  let stability: number
  let difficulty: number
  if (grade === 1) {
    // A lapse shortens stability but keeps the memory state; it is not wiped to a fixed interval.
    const afterFail = forgetStability(prior.difficulty, s, r)
    const shortTermFloor = s / Math.exp(W[17] * W[18])
    stability = roundTo(bound(Math.min(shortTermFloor, afterFail), MIN_STABILITY_DAYS, MAX_STABILITY_DAYS) * DAY, 3)
    difficulty = roundTo(nextDifficulty(prior.difficulty, grade), 4)
  } else {
    stability = roundTo(recallStability(prior.difficulty, s, r, grade) * DAY, 3)
    difficulty = roundTo(nextDifficulty(prior.difficulty, grade), 4)
  }
  const minutes = grade === 1 ? 10 : roundedInterval(stability)
  const streak = rating === 'known' ? (previous.streak ?? 0) + 1 : 0
  return { minutes, difficulty, stability, streak, dueAt: new Date(now + minutes * MINUTE).toISOString() }
}

// The v2 rule is kept verbatim for replaying history recorded before the upgrade.
// Its deadlines are not recomputed with the new model during merges.
export function nextReviewV2(previous: ReviewEvent | undefined, rating: Rating, now: number) {
  const legacyRecall = (e: ReviewEvent) => {
    const t = Math.max(0, (now - Date.parse(e.occurredAt)) / MINUTE)
    const span = intervalOf(e)
    return 1 / Math.sqrt(1 + (1 / .9 ** 2 - 1) * t / Math.max(1, span))
  }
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
    minutes = span - elapsed
    if (rating === 'hard') minutes = Math.min(minutes, 720)
    return { minutes, difficulty, streak, dueAt: new Date(now + minutes * MINUTE).toISOString() }
  } else {
    const challenge = bound((1 - legacyRecall(previous)) / .1, .5, 1.6)
    const ease = (11 - difficulty) / 10
    if (span <= 30) {
      minutes = rating === 'hard' ? 60 : 360
    } else if (rating === 'hard') {
      minutes = span < DAY ? span * (1.15 + .8 * ease * challenge)
        : Math.min(7 * DAY, span * (.55 + .6 * ease))
    } else {
      const growth = 1.2 + challenge * (ease * 1.5 + Math.min(5, streak) * .13)
      minutes = Math.max(span * growth, span < 360 ? 360 : DAY)
    }
  }
  const step = minutes >= DAY * 2 ? 720 : minutes >= 120 ? 60 : 1
  minutes = bound(Math.round(minutes / step) * step, 1, MAX_INTERVAL_DAYS * DAY)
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
