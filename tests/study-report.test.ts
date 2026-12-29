import { test } from 'node:test'
import assert from 'node:assert/strict'
import { demoBook as book } from '../src/demo.ts'
import { bookProgress, dayKey, shiftDay } from '../src/learning.ts'
import { wordKey, type ReviewEvent, type Target } from '../src/model.ts'
import { dailyHistory, examProjection, periodReport } from '../src/studyReport.ts'

const today = new Date(2028, 0, 2, 0, 4)
const first = book.entries[0]
const word:Target = { bookId:book.id,kind:'word',id:wordKey(first.word) }
const sense:Target = { bookId:book.id,kind:'sense',id:first.senses[0].id }
const other:Target = { ...word,id:wordKey(book.entries.find(e=>e.word!==first.word)!.word) }
function event(target:Target,days:number,rating:ReviewEvent['rating']='known'):ReviewEvent {
  const occurredAt = (days===0 ? today : shiftDay(today,days)).toISOString()
  return { id:crypto.randomUUID(),sessionId:'practice',target,rating,occurredAt,dueAt:occurredAt,ruleVersion:1,streak:1 }
}

test('reports count a word once on the earliest local date, grouping senses and ignoring unrelated books',()=>{
  const events = [event(sense,0),event(word,0,'again'),event(word,-2),event(other,0,'hard'),
    event({...word,bookId:'another'},0),event({...sense,id:'removed'},0)]
  const history = dailyHistory(book,events)
  assert.equal(history.size,2)
  assert.deepEqual(history.get(dayKey(today)),{fresh:1,known:1,attempts:3})
  assert.equal(history.get(dayKey(today))?.fresh,bookProgress(book,events,today).fresh)
  assert.deepEqual(history.get('2027-12-31'),{fresh:1,known:1,attempts:1})
  const result = periodReport(history,today,7)
  assert.equal(result.current.days,2)
  assert.equal(result.current.fresh,2)
  assert.equal(result.current.rate,50)
  assert.equal(result.series.at(-1)?.rate,33)
  assert.equal(result.series.at(-2)?.rate,undefined)
  assert.equal(result.previous.rate,undefined)
})

test('rolling weekly and monthly reports have disjoint preceding periods and distinguish zero from missing scores',()=>{
  const events = [-60,-59,-30,-29,-13,-7,-6,0,1].map(day=>event(word,day,'again'))
  const history = dailyHistory(book,events)
  const week = periodReport(history,today,7)
  assert.equal(week.current.attempts,2)
  assert.equal(week.previous.attempts,2)
  assert.equal(week.current.fresh,0)
  assert.equal(week.current.rate,0)
  const month = periodReport(history,today,30)
  assert.equal(month.current.attempts,5)
  assert.equal(month.previous.attempts,2)
  assert.equal(month.series.length,6)
  assert.equal(month.series.reduce((total,row)=>total+row.attempts,0),month.current.attempts)
  assert.equal(month.series[0].from,'2027-12-04')
  assert.equal(month.series[5].to,'2028-01-02')
})

test('exam estimate excludes exam day, caps at unseen, counts leap day, and never borrows an overrun from tomorrow',()=>{
  const project = (date:string,fresh=6,unseen=80)=>examProjection('2028-02-28',date,20,fresh,unseen)
  assert.deepEqual(project('2028-02-29'),{days:1,extra:14,left:66})
  assert.deepEqual(project('2028-03-01',35),{days:2,extra:20,left:60})
  assert.deepEqual(project('2028-03-01',4,2),{days:2,extra:2,left:0})
  assert.deepEqual(project('2028-03-01',0,0),{days:2,extra:0,left:0})
  for (const date of ['', '2028-02-28','2028-02-30','2027-12-30','broken']) assert.equal(project(date),undefined)
})
