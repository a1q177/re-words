import { DAY, estimatedRecall, memoryOf } from './memory.ts'
import { compareReviews, emptyScope, entryIndex, groupEntries, latestReviews, queueFromLatest, randomOrder, startReview, targetKey, unfinishedSessions } from './model.ts'
import type { Book, Data, Plan, ReviewEvent, Session, StudyItem } from './model.ts'

export const levels = ['未学习', '陌生', '模糊', '熟悉', '掌握'] as const
export const dayKey = (d: Date) => [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-')
export function shiftDay(d: Date, by: number) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()+by, 12)
}

export function calendar(events: ReviewEvent[], now: Date) {
  const days = new Map<string, number>()
  for (const event of events) {
    const date = dayKey(new Date(event.occurredAt))
    days.set(date, (days.get(date) ?? 0) + 1)
  }
  let streak = 0
  const offset = days.has(dayKey(now)) ? 0 : 1
  while (days.has(dayKey(shiftDay(now, -streak-offset)))) streak++
  return { days, streak }
}

export function levelOf(e: ReviewEvent | undefined, now: Date) {
  if (!e) return 0
  const recall = estimatedRecall(e, now.getTime())
  if (e.rating === 'again' || recall < .6) return 1
  if (e.rating === 'hard' || recall < .8) return 2
  return e.streak >= 2 && memoryOf(e).stability >= 14 * DAY && recall >= .9 ? 4 : 3
}

// Aggregate senses only for reporting. The scheduler keeps each target independent.
export function bookProgress(book: Book, events: ReviewEvent[], now: Date) {
  const groups = groupEntries(book.entries)
  const senses = new Map<string, string>()
  for (const group of groups) for (const entry of group.entries) {
    for (const sense of entry.senses) senses.set(sense.id, group.key)
  }
  type History = { first: ReviewEvent; last: ReviewEvent; misses: number; lastMiss?: ReviewEvent }
  const byWord = new Map<string, History>()
  for (const e of events) {
    if (e.target.bookId !== book.id) continue
    const key = e.target.kind === 'sense' ? senses.get(e.target.id) : e.target.id
    if (!key) continue
    const row: History = byWord.get(key) ?? { first:e, last:e, misses:0 }
    if (compareReviews(e, row.first) < 0) row.first = e
    if (compareReviews(e, row.last) > 0) row.last = e
    if (e.rating === 'again') {
      row.misses++
      if (!row.lastMiss || compareReviews(e,row.lastMiss)>0) row.lastMiss = e
    }
    byWord.set(key,row)
  }
  const counts = levels.map(()=>0)
  const today = dayKey(now)
  let fresh = 0
  const words = groups.map(group => {
    const row = byWord.get(group.key)
    const level = levelOf(row?.last, now)
    counts[level]++
    if (row && dayKey(new Date(row.first.occurredAt)) === today) fresh++
    return { ...group, level, misses: row?.misses ?? 0, lastMiss: row?.lastMiss }
  })
  const difficult = words.filter(w=>w.misses>=2 && w.level<4)
    .sort((a,b)=>b.misses-a.misses || a.level-b.level)
  const chapters = new Map<string, { total:number; studied:number; weak:number }>()
  for (const word of words) for (const chapter of new Set(word.entries.map(e=>e.chapter))) {
    const row = chapters.get(chapter) ?? { total:0, studied:0, weak:0 }
    row.total++
    if (word.level) row.studied++
    if (word.level===1 || word.level===2) row.weak++
    chapters.set(chapter, row)
  }
  return { counts, words, fresh, difficult, chapters }
}

export function difficultSession(book: Book, words: ReturnType<typeof bookProgress>['words']): Session {
  const items = words.map(({entries, key, lastMiss}): StudyItem => {
    const id = lastMiss?.target.kind === 'sense' && lastMiss.target.id
    const owner = id && entries.find(e=>e.senses.some(s=>s.id===id))
    if (owner && id) return {target: {bookId:book.id, kind:'sense', id}, senseId:id, entryIds:[owner.id]}
    return {target:{bookId:book.id, kind:'word', id:key}, entryIds:entries.map(e=>e.id)}
  })
  return { ...startReview(items,'顽固词训练 · '+book.title), purpose:'difficult' }
}

export function planFor(data: Data): Plan {
  const plan = data.settings.plan
  return { bookId: data.books.find(b=>b.id===plan?.bookId)?.id ?? data.books[0]?.id ?? '',
    limit:plan?.limit ?? 20, adaptive:plan?.adaptive ?? true, shuffle:plan?.shuffle ?? false }
}

export function dailyPlan(data: Data, book: Book, now: Date) {
  const plan = planFor(data)
  const { words, senses } = entryIndex(book)
  const seen = new Set<string>()
  const previous = new Map<string, ReviewEvent>()
  const today = dayKey(now)
  let reviewed = 0, fresh = 0
  // Stored events are ordered by time. Imported backups may be out of order.
  const outOfOrder = data.events.some((e,i)=>i>0 && compareReviews(e,data.events[i-1])<0)
  for (const e of outOfOrder ? [...data.events].sort(compareReviews) : data.events) {
    const key = targetKey(e.target)
    const prior = previous.get(key)
    if (prior && Date.parse(prior.dueAt)<=Date.parse(e.occurredAt) && dayKey(new Date(e.occurredAt))===today) reviewed++
    previous.set(key,e)
    // The plan only needs each word's first encounter, not its full mastery
    // report. A new sense of a previously learned word is not another new word.
    if (e.target.bookId !== book.id) continue
    const word = e.target.kind === 'word' ? e.target.id : senses.get(e.target.id)?.word
    if (!word || seen.has(word) || !words.has(word)) continue
    seen.add(word)
    if (dayKey(new Date(e.occurredAt))===today) fresh++
  }
  // Ties in the queue retain the original insertion order, including on imports.
  const due = queueFromLatest(data.books,outOfOrder ? latestReviews(data.events) : previous,'due',now)
  const unseen = words.size - seen.size
  const reviewGoal = reviewed+due.length
  const adjusted = plan.adaptive && reviewGoal >= plan.limit*2 ? Math.ceil(plan.limit/2) : plan.limit
  const goal = Math.min(adjusted, unseen+fresh)
  const remaining = Math.max(0, goal-fresh)
  const total = goal + reviewGoal
  const percent = total ? Math.floor((Math.min(fresh,goal)+reviewed)*100/total) : 100
  const daysLeft = Math.ceil(Math.max(0,unseen-remaining)/plan.limit)
  function drawNew(count: number, shuffle?: boolean, queued?: Set<string>): StudyItem[] {
    if (!count) return []
    const candidates: string[] = []
    for (const key of words.keys()) {
      if (seen.has(key) || queued?.has(key)) continue
      candidates.push(key)
      if (!shuffle && candidates.length===count) break
    }
    return (shuffle ? randomOrder(candidates) : candidates).slice(0,count).map(key => ({
      target: { bookId: book.id, kind: 'word', id: key },
      entryIds: [...words.get(key)!],
    }))
  }
  function newCards(): Session {
    const session = startReview(drawNew(remaining, plan.shuffle), '每日新词 · '+book.title)
    return { ...session, purpose:'daily', scope:emptyScope(book.id), cardStyle:'word',
      ...(plan.shuffle && { shuffled:true }) }
  }
  // A free practice round or a change in quota can make a saved queue stale.
  // Keep intentional repeats and any pending answer. Reindex the undo slot.
  function resumeDaily(): Session | undefined {
    const saved = unfinishedSessions(data).find(s=>s.purpose==='daily' && s.scope?.bookId===book.id)
    if (!saved) return
    const items = saved.items.slice(0,saved.position)
    const added = new Set<string>()
    let insertedAt: number | undefined
    for (let i=saved.position; i<saved.items.length; i++) {
      const item = saved.items[i]
      const last = previous.get(targetKey(item.target))
      const repeat = last?.sessionId===saved.id && last.rating==='again'
      if (saved.viewingMiss && i===saved.position || repeat || i===saved.undo?.insertedAt) {
        if (i===saved.undo?.insertedAt) insertedAt = items.length
      } else {
        if (seen.has(item.target.id) || added.has(item.target.id) || added.size>=remaining) continue
        added.add(item.target.id)
      }
      items.push(item)
    }
    // If a quota grew or a new day started, extend the original ordering.
    if (added.size < remaining) items.push(...drawNew(remaining - added.size, saved.shuffled, added))
    if (items.length===saved.position) return
    if (items.length===saved.items.length && items.every((item,i)=>item===saved.items[i])) return saved
    const undo = saved.undo && { ...saved.undo, length:items.length-Number(insertedAt!==undefined), insertedAt }
    return { ...saved, items, undo }
  }
  const resume = resumeDaily()
  const review = () => startReview(due.slice(0,30).map(row=>row.item),'到期复习')
  return { goal, adjusted, fresh, remaining, reviewed, due:due.length, reviewGoal, percent, daysLeft,
    resume, totalWords:words.size, unseen, newCards, review }
}
