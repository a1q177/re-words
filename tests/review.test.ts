import test from 'node:test'
import assert from 'node:assert/strict'
import { cet4Id, cet6Id, cetBook } from '../src/pack.ts'
import { emptyScope, getReviewQueue, startCards } from '../src/model.ts'
import type { Data, Rating, ReviewEvent } from '../src/model.ts'
import { dayKey, shiftDay } from '../src/learning.ts'
import { reviewQueues, reviewWeek } from '../src/review.ts'

const now = new Date(2026,11,30,13,30)
const books = [cet4Id,cet6Id].map(id => cetBook(id, [['abandon','放弃','',''], ['ability','能力','','']]))
const items = books.flatMap(book => startCards(book,emptyScope(book.id),'word',false).items)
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
