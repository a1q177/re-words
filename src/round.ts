import { compareReviews, latestReviews, sessionKind, targetKey, unfinishedSessions } from './model.ts'
import type { Data, ReviewEvent, Session } from './model.ts'
import { reviewPlan } from './learning.ts'
import { createCardLookup } from './cardDeck.ts'

// "First try" and "needs review now" are different after a successful retry.
export function roundSummary(events: ReviewEvent[], id: string) {
  const round = events.filter(event=>event.sessionId===id).sort(compareReviews)
  const first = new Map<string,ReviewEvent>()
  const missed = new Set<string>()
  const counts = { known:0, hard:0, again:0 }
  for (const event of round) {
    const key=targetKey(event.target)
    if (!first.has(key)) first.set(key,event)
    if (event.rating==='again') missed.add(key)
  }
  for (const event of latestReviews(round).values()) counts[event.rating]++
  const known = [...first.values()].filter(event=>event.rating==='known').length
  return { counts, missed, total:first.size, rate:first.size ? Math.round(100*known/first.size) : null }
}

export function roundActions(data:Data, session:Session, now:Date) {
  const summary=roundSummary(data.events,session.id)
  const lookup=createCardLookup(data.books)
  const toFind = new Set(summary.missed)
  const retry = session.items.flatMap(item=>{
    if (!toFind.delete(targetKey(item.target))) return []
    const {word}=lookup(item)
    return word ? [{word,item}] : []
  })
  const parked=unfinishedSessions(data).find(s=>sessionKind(s)==='review')
  return {...summary,retry,parked,...reviewPlan(data,now)}
}
