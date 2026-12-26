import { estimatedRecall, MINUTE, nextReview, RULE_VERSION } from './memory.ts'
import type { ReviewEvent } from './model.ts'

export const sampleCount = 96
export type WindowDays = 1 | 7 | 30

// One active plan per target. Simulate successive on-time, unaided recalls on copies only.
export function forecast(latest: ReviewEvent[], now: number, days: WindowDays) {
  const history: ReviewEvent[] = latest.length ? latest : [{
    id: 'example', sessionId: 'example', target: { bookId: 'example', kind: 'word', id: 'retain' },
    rating: 'known', occurredAt: new Date(now).toISOString(), ruleVersion: RULE_VERSION,
    ...nextReview(undefined, 'known', now),
  }]
  const simulated = history.slice()
  return Array.from({length: sampleCount+1}, (_,i) => {
    const at = now + i * days * 1440 * MINUTE / sampleCount
    let studied = 0, skipped = 0
    history.forEach((original,j)=>{
      let event = simulated[j]
      if (i) {
        let due = Math.max(now, Date.parse(event.dueAt))
        while (due <= at) {
          const { dueAt, streak, difficulty, stability } = nextReview(event,'known',due)
          event = { ...event, occurredAt: new Date(due).toISOString(), rating:'known', dueAt, streak, difficulty, stability, ruleVersion: RULE_VERSION }
          due = Date.parse(dueAt)
        }
        simulated[j] = event
      }
      studied += estimatedRecall(event, at)
      skipped += estimatedRecall(original, at)
    })
    return { at, studied: studied/history.length, skipped: skipped/history.length }
  })
}
