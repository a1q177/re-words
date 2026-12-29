// Keep the upper bound consistent with the largest daily preset. A short
// countdown must not turn an unfinished book into a single giant session.
export const examLimit = 50

export function isExamDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value
}

// Compare date-only UTC midnights so daylight saving changes do not add or
// remove a study day. Include today, exclude the exam day.
export function daysBeforeExam(today: string, exam: string | undefined) {
  return isExamDate(exam) && exam > today ? (Date.parse(exam) - Date.parse(today)) / 86_400_000 : 0
}

export function examPace(today: string, exam: string | undefined, fresh: number, unseen: number) {
  const days = daysBeforeExam(today, exam)
  if (!days) return
  // Use the outstanding count at the start of the day. The target stays
  // stable as the learner grades new cards, including in free practice.
  const needed = Math.ceil((unseen + fresh) / days)
  const limit = Math.min(examLimit, Math.max(1, needed))
  return { days, needed, limit }
}

export function adjustedLimit(limit: number, adaptive: boolean, reviews: number) {
  return adaptive && reviews >= limit * 2 ? Math.ceil(limit / 2) : limit
}
