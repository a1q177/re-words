import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { readBackup, writeBackup } from '../src/backup.ts'
import { cetGroups } from '../src/cetTransition.ts'
import { demoBook, makeInitialData } from '../src/demo.ts'
import { daysBeforeExam, examPace, isExamDate } from '../src/examPlan.ts'
import { bookProgress, calendar, dailyPlan, dayKey, planFor, shiftDay, studiedCount } from '../src/learning.ts'
import { DAY } from '../src/memory.ts'
import { activateSession, canResumeSelfTest, emptyScope, entryIndex, getReviewQueue,
  rateCard, startCards, startReading, undoRating, type Data, type ReviewEvent, type StudyItem } from '../src/model.ts'
import { cet4Id, cet6Id, cetBook } from '../src/pack.ts'

const now = new Date(2028,1,28,12)
const today = dayKey(now)
const examDate = dayKey(shiftDay(now,4))
const cards = startCards(demoBook,emptyScope(demoBook.id),'word',true)
const senses = startCards(demoBook,emptyScope(demoBook.id),'example',true)
function event(item:StudyItem, change:Partial<ReviewEvent> = {}):ReviewEvent {
  return {
    id:crypto.randomUUID(), sessionId:'past', target:item.target, occurredAt:now.toISOString(),
    rating:'known', ruleVersion:3, streak:2, stability:20*DAY, difficulty:3,
    dueAt:shiftDay(now,20).toISOString(), ...change,
  }
}
function examData() {
  const data = makeInitialData()
  data.settings.plan = {...planFor(data),examDate,limit:10}
  return data
}

test('an exam pace is opt-in, stable during the day, capped, and stops on the local exam date',()=>{
  assert.equal(daysBeforeExam(today,'2028-03-01'),2)
  assert.equal(daysBeforeExam('2028-12-31','2029-01-01'),1)
  for (const invalid of ['2028-02-31','2027-02-29','2027-2-01','',42]) assert.equal(isExamDate(invalid),false)
  assert.equal(examPace(today,'2028-02-29',0,5407)?.limit,50)
  assert.equal(examPace(today,'2028-02-29',0,5407)?.needed,5407)
  const data = examData()
  assert.equal(dailyPlan(makeInitialData(),demoBook,now).limit,20)
  assert.equal(dailyPlan(data,demoBook,now).goal,6)
  const first = dailyPlan(data,demoBook,now).newCards()
  const rated = rateCard(activateSession(data,first),first.id,0,'known',now)
  const plan = dailyPlan(rated,demoBook,now)
  assert.equal(plan.examDays,4)
  assert.equal(plan.goal,6)
  assert.equal(plan.remaining,5)
  assert.equal(plan.resume?.position,1)
  assert.equal(dailyPlan(rated,demoBook,shiftDay(now,1)).goal,7)
  assert.equal(dailyPlan(rated,demoBook,shiftDay(now,4)).limit,10)
  assert.equal(dailyPlan(rated,demoBook,shiftDay(now,4)).examDays,0)
  assert.equal(planFor(readBackup(writeBackup(rated))).examDate,examDate)
  data.settings.plan!.examDate = '2028-02-31'
  assert.throws(()=>readBackup(writeBackup(data)))
  data.settings.plan!.bookId = 'removed'
  assert.equal(planFor(data).examDate,undefined)
})

test('cross-book review pressure halves the exam pace, retaining the manual fallback',()=>{
  const data = examData()
  const four = cetBook(cet4Id,demoBook.entries.map(e=>[e.word,'示例','','']))
  data.books.push(four)
  data.events = startReading(four,emptyScope(four.id)).items.slice(0,12).map(item=>event(item,{
    occurredAt:shiftDay(now,-1).toISOString(),dueAt:now.toISOString(),
  }))
  const plan = dailyPlan(data,demoBook,now)
  assert.equal(plan.limit,6)
  assert.equal(plan.adjusted,3)
  assert.equal(plan.bookDue,0)
  assert.equal(plan.due,12)
  assert.equal(plan.newCards().items.length,3)
  data.settings.plan!.adaptive = false
  assert.equal(dailyPlan(data,demoBook,now).goal,6)
  assert.equal(dailyPlan(data,four,now).limit,10)
})

test('history indexing follows clock boundaries, event replacement, undo and stale targets',()=>{
  const data = makeInitialData()
  const later = new Date(now.getTime()+10_000)
  data.events = [event(cards.items[0],{dueAt:later.toISOString()}),event(cards.items[1])]
  const before = dailyPlan(data,demoBook,now)
  assert.equal(before.nextDueAt,later.toISOString())
  assert.equal(before.due,0)
  assert.equal(studiedCount(data,demoBook),2)
  const after = dailyPlan(data,demoBook,later)
  assert.equal(after.due,1)
  assert.equal(after.bookDue,1)
  assert.equal(after.nextDueAt,data.events[1].dueAt)
  assert.deepEqual(after.review().items,getReviewQueue(data,'due',later).map(x=>x.item))
  assert.equal(calendar(data.events,later).days.get(today),2)
  const daily = after.newCards()
  const rated = rateCard(activateSession(data,daily),daily.id,0,'known',later)
  assert.equal(studiedCount(rated,demoBook),3)
  assert.equal(studiedCount(undoRating(rated),demoBook),2)
  const edited = {...demoBook,entries:demoBook.entries.slice(1)}
  const changed = {...data,books:[edited]}
  assert.equal(studiedCount(changed,edited),1)
  assert.equal(dailyPlan(changed,edited,later).bookDue,0)
  assert.equal(dailyPlan(changed,edited,shiftDay(now,1)).fresh,0)
})

test('sense ratings affect their chapter only; word ratings affect every occurrence once',()=>{
  const maintain = senses.items.filter(i=>entryIndex(demoBook).senses.get(i.senseId!)?.word==='maintain')
  const general = cards.items.find(i=>i.target.id==='maintain')!
  const first = event(maintain[0],{rating:'again'})
  const report = bookProgress(demoBook,[first,event(maintain[1],{rating:'hard'})],now)
  assert.equal(report.chapters.get('U1R1')?.studied,1)
  assert.equal(report.chapters.get('U2R1')?.studied,0)
  assert.equal(report.fresh,1)
  const all = event(general,{occurredAt:shiftDay(now,-1).toISOString()})
  const mixed = bookProgress(demoBook,[first,all],now)
  assert.equal(mixed.chapters.get('U1R1')?.weak,1)
  assert.equal(mixed.chapters.get('U2R1')?.studied,1)
  assert.equal(mixed.chapters.get('U2R1')?.weak,0)
  assert.equal(mixed.fresh,0)
})

test('CET-6 transition scopes filter both study modes, freeze on save and keep review targets independent',()=>{
  const load = (id:string,name:string)=>cetBook(id,JSON.parse(readFileSync(new URL('../src/'+name+'.json',import.meta.url),'utf8')))
  const six = load(cet6Id,'cet6')
  const four = load(cet4Id,'cet4')
  const dictionary = new Set(entryIndex(four).words.keys())
  const initial = cetGroups(six,undefined,dictionary,[],now)
  assert.equal(initial.extra.length,1954)
  assert.equal(initial.unmastered.length,5407)
  assert.equal(initial.weak.length,0)
  const common = startReading(four,emptyScope(four.id)).items.filter(i=>entryIndex(six).words.has(i.target.id))
  const [mastered,weak,familiar] = common
  const events = [event(mastered),event(weak,{rating:'hard'}),event(familiar,{streak:1})]
  const groups = cetGroups(six,four,dictionary,events,now)
  assert.equal(groups.unmastered.length,5406)
  assert.equal(groups.unmastered.includes(mastered.target.id),false)
  assert.ok(groups.unmastered.includes(familiar.target.id))
  assert.deepEqual(groups.weak,[weak.target.id])
  const scope = {...emptyScope(six.id),cetMode:'weak' as const,cetWords:groups.weak}
  const reading = startReading(six,scope)
  const session = startCards(six,scope,'word',false)
  assert.equal(session.items.length,1)
  assert.deepEqual(session.items[0].target,{...weak.target,bookId:six.id})
  assert.ok(canResumeSelfTest(reading,session))
  assert.ok(!canResumeSelfTest(reading,{...session,scope:{...scope,cetWords:[mastered.target.id]}}))
  assert.ok(!canResumeSelfTest(reading,{...session,scope:emptyScope(six.id)}))
  assert.equal(startReading(six,{...scope,letter:'Z'}).items.length,0)
  const data:Data = {...makeInitialData(),books:[four,six],events,session,paused:reading}
  const saved = readBackup(writeBackup(data))
  assert.deepEqual(saved.paused?.scope,scope)
  assert.equal(studiedCount(data,six),0)
  const next = rateCard(data,session.id,0,'known',now)
  assert.equal(studiedCount(next,six),1)
  assert.equal(getReviewQueue(next,'all',now).length,4)
  assert.throws(()=>readBackup(writeBackup({...data,session:{...session,scope:{...scope,cetWords:undefined}}})))
})
