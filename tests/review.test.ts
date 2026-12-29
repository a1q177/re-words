import test from 'node:test'
import assert from 'node:assert/strict'
import { cet4Id, cet6Id, cetBook } from '../src/pack.ts'
import { emptyScope, getReviewQueue, rateCard, resolveItem, startCards, startReview } from '../src/model.ts'
import type { Data, Rating, ReviewEvent } from '../src/model.ts'
import { dailyPlan, dayKey, shiftDay } from '../src/learning.ts'
import { nextReview } from '../src/memory.ts'
import { reviewQueues, reviewWeek } from '../src/review.ts'

const now = new Date(2026,11,30,13,30)
const books = [cet4Id,cet6Id].map(id => cetBook(id, [['abandon','放弃','',''], ['ability','能力','','']]))
const items = books.flatMap(book => startCards(book,emptyScope(book.id),'word',false).items)
test('indexed previews ignore missing or duplicate IDs and preserve the book order and selected sense',()=>{
  const [one,two]=books[0].entries
  const item={...items[0],entryIds:[two.id,'removed',one.id,two.id],senseId:two.senses[0].id}
  const result=resolveItem(books[0],item)
  assert.deepEqual(result.entries,[one,two])
  assert.equal(result.word,two.word)
  assert.equal(result.sense,two.senses[0])
  assert.equal(resolveItem({...books[0],entries:[one]},item).sense,undefined)
})

function rating(index: number, when: Date, rating: Rating = 'known'): ReviewEvent {
  return {
    id:'log-'+index+'-'+when.getTime(), target:items[index].target, sessionId:'review', rating,
    dueAt:when.toISOString(), occurredAt:shiftDay(when,-2).toISOString(), ruleVersion:1, streak:1,
  }
}

test('review filters scope duplicate headwords by book and keep early cards out of due practice', () => {
  const data: Data = { books, session:null, settings:{mask:false,mnemonics:true}, events:[
    rating(0,shiftDay(now,-8),'again'), rating(0,now,'known'), rating(1,shiftDay(now,-3),'again'),
    rating(2,shiftDay(now,1),'hard'), rating(3,shiftDay(now,-1),'hard'),
  ] }
  const rows = getReviewQueue(data,'all',now)
  const queues = reviewQueues(rows,'',now)
  assert.deepEqual(queues.due, getReviewQueue(data,'due',now))
  assert.equal(queues.due.length,3)
  assert.equal(queues.again.length,1)
  assert.equal(queues.hard.length,2)
  assert.equal(queues.all.length,4)
  assert.equal(queues.all[queues.due.length].event.dueAt, shiftDay(now,1).toISOString())
  const six = reviewQueues(rows,cet6Id,now)
  assert.equal(six.all.length,2)
  assert.equal(six.due.length,1)
  assert.equal(six.again.length,0)
  assert.equal(six.due[0].item.target.bookId,cet6Id)
})

test('seven local dates include overdue and later today once and roll over the year', () => {
  const dates = [-4,-1,0,1,2,6,7].map(i => shiftDay(now,i))
  dates.push(new Date(2026,11,30,23,59), new Date(2026,11,31,0,0))
  const week = reviewWeek(dates.map(date => rating(0,date)),now)
  assert.deepEqual(week.map(d => d.count), [4,2,1,0,0,0,1])
  assert.deepEqual(week.map(d => d.label), ['今天','12/31','1/1','1/2','1/3','1/4','1/5'])
  assert.equal(dayKey(shiftDay(now,2)),'2027-01-01')
})

test('cached word groups keep chapter order, isolate sessions and follow replacement entries', () => {
  const [one,two] = books[0].entries
  const updated = {...books[0],entries:[one,{...two,word:'  ＡBANDON ',chapter:'U2'}]}
  const events = [rating(0,now),{...rating(1,now),target:{
    bookId:updated.id, kind:'sense' as const, id:two.senses[0].id,
  }}]
  const data:Data = {books:[updated], events, settings:{mask:false,mnemonics:true}, session:null}
  const plan = dailyPlan(data,updated,now)
  assert.equal(plan.totalWords,1)
  assert.equal(plan.unseen,0)
  const items = plan.review().items
  assert.deepEqual(items.map(item=>item.entryIds),[[one.id,two.id],[two.id]])
  items[0].entryIds.pop()
  assert.deepEqual(getReviewQueue(data,'due',now)[0].item.entryIds,[one.id,two.id])
  const edited = {...updated,entries:[one]}
  const changed = dailyPlan({...data,books:[edited]},edited,now)
  assert.equal(changed.due,1)
  assert.deepEqual(changed.review().items[0].entryIds,[one.id])
})

test('a rating uses the latest matching target but honours a prior miss in the round', () => {
  const session = startReview(items,'review')
  const previous = {...rating(0,now),id:'z',stability:4321,ruleVersion:3 as const}
  const missed = {...rating(0,now,'again'),id:'a',sessionId:session.id}
  const unrelated = {...rating(2,shiftDay(now,1),'again'),sessionId:session.id}
  const data: Data = {books, session, settings:{mask:false,mnemonics:true}, events:[previous,unrelated,missed]}
  const result = rateCard(data,session.id,0,'again',now)
  assert.equal(result.events.at(-1)?.stability,nextReview(previous,'again',now.getTime()).stability)
  assert.equal(result.session?.items.length,items.length)
  const otherBook = rateCard({...data,events:[previous,unrelated]},session.id,0,'again',now)
  assert.equal(otherBook.session?.items.length,items.length+1)
})
