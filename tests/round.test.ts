import test from 'node:test'
import assert from 'node:assert/strict'
import { demoBook, makeInitialData } from '../src/demo.ts'
import { emptyScope, rateCard, startCards, startReview, undoRating, type ReviewEvent } from '../src/model.ts'
import { roundActions, roundSummary } from '../src/round.ts'

const now = new Date(2026, 5, 10, 12)
const words = startCards(demoBook, emptyScope(demoBook.id), 'word', false).items
const senses = startCards(demoBook, emptyScope(demoBook.id), 'example', false).items

test('round reports retain corrected misses and distinguish a word and its sense', () => {
  const session = startReview([words[0], senses[0], words[1]], '本轮')
  let data = makeInitialData()
  data.session = session
  const grades = ['again','known','hard','known'] as const
  for (const [i, grade] of grades.entries()) {
    data = rateCard(data,session.id,i,grade,new Date(now.getTime()+i*1000))
  }
  const result = roundActions(data,data.session!,now)
  assert.equal(result.total,3)
  assert.equal(result.rate,33)
  assert.deepEqual(result.counts,{known:2,hard:1,again:0})
  assert.deepEqual(result.retry.map(row=>row.item),[words[0]])
  assert.deepEqual(roundSummary([...data.events].reverse(),session.id).rate,result.rate)
  const undo = undoRating(data)
  assert.deepEqual(roundSummary(undo.events,session.id).counts,{known:1,hard:1,again:1})
  assert.equal(roundSummary(undo.events,'empty').rate,null)
})

test('next round caps due reviews, preserves a paused filtered queue and counts tomorrow across books', () => {
  const data = makeInitialData()
  const book2 = {...demoBook,id:'another'}
  data.books.push(book2)
  const other = startCards(book2,emptyScope(book2.id),'word',false).items
  const daily = {...startCards(demoBook, emptyScope(demoBook.id),'word',false),position:words.length}
  data.session = daily
  const parked = {...startReview(other.slice(0,4),'自定义范围'),position:2}
  data.paused = parked
  data.events = [...words,...other].map(({target},i):ReviewEvent=>({
    target,id:String(i),sessionId:'previous',ruleVersion:1,streak:1,rating:'known',
    occurredAt:new Date(2026,5,8).toISOString(),
    dueAt:new Date(2026,5,10+Number(i===0 || i===words.length)).toISOString(),
  }))
  const result = roundActions(data,daily,now)
  assert.equal(result.tomorrow,2)
  assert.equal(result.nextCount,30)
  assert.equal(result.review().items.length,30)
  assert.equal(result.parked,parked)
  assert.equal(result.total,0)
  const short = roundActions({...data,paused:null,events:data.events.slice(0,4)},daily,now)
  assert.equal(short.parked,undefined)
  assert.equal(short.nextCount,3)
  assert.deepEqual(short.review().items,words.slice(1,4))
})
