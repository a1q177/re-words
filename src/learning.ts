import { DAY, estimatedRecall, memoryOf } from './memory.ts'
import { adjustedLimit, examPace } from './examPlan.ts'
import { compareReviews, emptyScope, entryIndex, groupEntries, latestReviews, queueFromLatest, randomOrder, startReview, targetKey, unfinishedSessions } from './model.ts'
import type { Book, Data, Plan, ReviewEvent, Session, StudyItem } from './model.ts'

export const levels = ['未学习', '陌生', '模糊', '熟悉', '掌握'] as const
export const dayKey = (d: Date) => [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-')
export function shiftDay(d: Date, by: number) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()+by, 12)
}

const calendarCache = new WeakMap<ReviewEvent[], {zone:number; days:Map<string,number>}>()
export function calendar(events: ReviewEvent[], now: Date) {
  const zone = now.getTimezoneOffset()
  let cached = calendarCache.get(events)
  if (!cached || cached.zone !== zone) {
    const days = new Map<string, number>()
    for (const event of events) {
      const date = dayKey(new Date(event.occurredAt))
      days.set(date, (days.get(date) ?? 0) + 1)
    }
    cached = {zone, days}
    calendarCache.set(events,cached)
  }
  const { days } = cached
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

type History = {
  first:ReviewEvent; last:ReviewEvent; misses:number; lastMiss?:ReviewEvent
  wordCard?:ReviewEvent; byChapter?:Map<string,ReviewEvent>
}
const reports = new WeakMap<ReviewEvent[], WeakMap<Book, {
  groups:ReturnType<typeof groupEntries>; byWord:Map<string,History>
}>>()

function wordHistories(book:Book, events:ReviewEvent[]) {
  let books = reports.get(events)
  if (!books) reports.set(events, books=new WeakMap())
  const cached = books.get(book)
  if (cached) return cached
  const groups = groupEntries(book.entries)
  const {senses,positions} = entryIndex(book)
  const byWord = new Map<string, History>()
  for (const e of events) {
    if (e.target.bookId !== book.id) continue
    const owner = e.target.kind === 'sense' ? senses.get(e.target.id) : undefined
    const key = e.target.kind === 'word' ? e.target.id : owner?.word
    if (!key) continue
    const row: History = byWord.get(key) ?? { first:e, last:e, misses:0 }
    if (e!==row.first && compareReviews(e, row.first) < 0) row.first = e
    if (e!==row.last && compareReviews(e, row.last) > 0) row.last = e
    if (owner) {
      const chapter = book.entries[positions.get(owner.entryId)!].chapter
      row.byChapter ??= new Map()
      const previous = row.byChapter.get(chapter)
      if (!previous || compareReviews(e,previous)>0) row.byChapter.set(chapter,e)
    } else if (!row.wordCard || compareReviews(e,row.wordCard)>0) row.wordCard = e
    if (e.rating === 'again') {
      row.misses++
      if (!row.lastMiss || compareReviews(e,row.lastMiss)>0) row.lastMiss = e
    }
    byWord.set(key,row)
  }
  const history = {groups,byWord}
  books.set(book, history)
  return history
}

// A word card covers the spelling everywhere. A sense card contributes
// chapter progress only where that particular sense occurs.
export function bookProgress(book: Book, events: ReviewEvent[], now: Date) {
  const {groups,byWord} = wordHistories(book,events)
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
    const history = byWord.get(word.key)
    const general = history?.wordCard
    const specific = history?.byChapter?.get(chapter)
    const latest = !general || specific && compareReviews(specific,general)>0 ? specific : general
    const level = latest===history?.last ? word.level : levelOf(latest,now)
    const row = chapters.get(chapter) ?? { total:0, studied:0, weak:0 }
    row.total++
    if (level) row.studied++
    if (level===1 || level===2) row.weak++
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
  const bookId = data.books.find(b=>b.id===plan?.bookId)?.id ?? data.books[0]?.id ?? ''
  return { bookId, ...(plan?.examDate && bookId===plan.bookId && {examDate:plan.examDate}),
    limit:plan?.limit ?? 20, adaptive:plan?.adaptive ?? true, shuffle:plan?.shuffle ?? false }
}

// A review or edit replaces the corresponding array. Share this immutable
// history index across shelf tiles, the plan, and clock ticks. Due counts use
// sorted deadlines, while recall ranking is needed only when a round starts.
type Progress = { seen:Set<string>; fresh:Map<string,number>; deadlines:number[] }
type Schedule = {
  books:Book[]; zone:number; byBook:Map<string,Progress>
  latest:Map<string,ReviewEvent>; reviewed:Map<string,number>; deadlines:number[]
}
const schedules = new WeakMap<ReviewEvent[], Schedule>()

function scheduleFor(data:Data, now:Date): Schedule {
  const zone = now.getTimezoneOffset()
  const cached = schedules.get(data.events)
  if (cached && cached.books===data.books && cached.zone===zone) return cached
  const byBook = new Map<string,Progress>()
  const books = new Map(data.books.map(book=>[book.id,book]))
  for (const book of data.books) byBook.set(book.id,{seen:new Set(),fresh:new Map(),deadlines:[]})
  const reviewed = new Map<string,number>()
  const days = new Map<string,number>()
  const previous = new Map<string, ReviewEvent>()
  // Stored events are ordered by time. Imported backups may be out of order.
  const outOfOrder = data.events.some((e,i)=>i>0 && compareReviews(e,data.events[i-1])<0)
  for (const e of outOfOrder ? [...data.events].sort(compareReviews) : data.events) {
    const date = new Date(e.occurredAt)
    const day = dayKey(date)
    days.set(day,(days.get(day) ?? 0)+1)
    const key = targetKey(e.target)
    const prior = previous.get(key)
    if (prior && Date.parse(prior.dueAt)<=date.getTime()) reviewed.set(day,(reviewed.get(day) ?? 0)+1)
    previous.set(key,e)
    const book = books.get(e.target.bookId)
    if (!book) continue
    const {seen,fresh} = byBook.get(book.id)!
    const {words,senses} = entryIndex(book)
    const word = e.target.kind === 'word' ? e.target.id : senses.get(e.target.id)?.word
    if (!word || seen.has(word) || !words.has(word)) continue
    seen.add(word)
    fresh.set(day,(fresh.get(day) ?? 0)+1)
  }
  // Ties in the queue retain the original insertion order, including on imports.
  const latest = outOfOrder ? latestReviews(data.events) : previous
  const deadlines:number[] = []
  for (const {target,dueAt} of latest.values()) {
    const book = books.get(target.bookId)
    if (!book) continue
    const index = entryIndex(book)
    if (!(target.kind==='word' ? index.words : index.senses).has(target.id)) continue
    const at = Date.parse(dueAt)
    deadlines.push(at)
    byBook.get(book.id)!.deadlines.push(at)
  }
  deadlines.sort((a,b)=>a-b)
  for (const value of byBook.values()) value.deadlines.sort((a,b)=>a-b)
  const result = {books:data.books,zone,byBook,latest,reviewed,deadlines}
  calendarCache.set(data.events,{zone,days})
  schedules.set(data.events,result)
  return result
}

function dueCount(deadlines:number[], now:Date) {
  let low=0, high=deadlines.length
  while (low<high) {
    const mid = Math.floor((low+high)/2)
    if (deadlines[mid]<=now.getTime()) low=mid+1
    else high=mid
  }
  return low
}

export function studiedCount(data:Data, book:Book) {
  return scheduleFor(data,new Date()).byBook.get(book.id)?.seen.size ?? 0
}

export const reviewLimit = 30
// Count from the existing sorted deadlines. Resolve and rank the cards only
// when a learner actually starts the next batch.
export function reviewPlan(data:Data, now:Date) {
  const {deadlines,latest} = scheduleFor(data,now)
  const due = dueCount(deadlines,now)
  const endOfDay = (offset:number)=>new Date(now.getFullYear(),now.getMonth(),now.getDate()+offset+1,0,0,0,-1)
  const tomorrow = dueCount(deadlines,endOfDay(1))-dueCount(deadlines,endOfDay(0))
  const review = () => startReview(queueFromLatest(data.books,latest,'due',now).slice(0,reviewLimit).map(row=>row.item),'到期复习')
  return { due, tomorrow, nextCount:Math.min(due,reviewLimit), review }
}

export function dailyPlan(data: Data, book: Book, now: Date) {
  const plan = planFor(data)
  const { words } = entryIndex(book)
  const today = dayKey(now)
  const index = scheduleFor(data,now)
  const progress = index.byBook.get(book.id)
  const seen = progress?.seen ?? new Set<string>()
  const fresh = progress?.fresh.get(today) ?? 0
  const previous = index.latest
  const reviewed = index.reviewed.get(today) ?? 0
  const {due,review} = reviewPlan(data,now)
  const nextDueAt = due < index.deadlines.length ? new Date(index.deadlines[due]).toISOString() : undefined
  const bookDue = dueCount(progress?.deadlines ?? [],now)
  const unseen = words.size - seen.size
  const reviewGoal = reviewed+due
  const pace = plan.bookId===book.id ? examPace(today,plan.examDate,fresh,unseen) : undefined
  const limit = pace?.limit ?? plan.limit
  const examDays = pace?.days ?? 0
  const adjusted = adjustedLimit(limit,plan.adaptive,reviewGoal)
  const goal = Math.min(adjusted, unseen+fresh)
  const remaining = Math.max(0, goal-fresh)
  const total = goal + reviewGoal
  const percent = total ? Math.floor((Math.min(fresh,goal)+reviewed)*100/total) : 100
  const afterToday = Math.max(0,unseen-remaining)
  // When the cap prevents finishing before the exam, forecast the remainder
  // at the manual pace that resumes on exam day.
  const daysLeft = pace && afterToday > (examDays-1)*limit
    ? examDays-1 + Math.ceil((afterToday-(examDays-1)*limit)/plan.limit)
    : Math.ceil(afterToday/limit)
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
  return { goal, limit, examDays, adjusted, fresh, remaining, reviewed, due, bookDue, nextDueAt, reviewGoal, percent, daysLeft,
    resume, totalWords:words.size, unseen, newCards, review }
}
