import test from 'node:test'
import assert from 'node:assert/strict'
import { makeInitialData, demoBook } from '../src/demo.ts'
import { nextReview, retention, intervalOf, MINUTE, DAY } from '../src/memory.ts'
import { readBackup, writeBackup } from '../src/backup.ts'
import { rateCard, undoRating, emptyScope, startCards, continueAfterMiss, getReviewQueue } from '../src/model.ts'
import type { Data, ReviewEvent } from '../src/model.ts'
const now = Date.parse('2026-12-01T10:22:00Z')
const initial = (): Data => ({ ...makeInitialData(), session: startCards(demoBook,emptyScope(demoBook.id),'word',false) })
const entry = (rating:ReviewEvent['rating'], at=now) :ReviewEvent=>{
 const data = initial()
 return rateCard(data,data.session!.id,0,rating,new Date(at)).events[0]
}
test('miss flips and saves once, even after a backup, undo removes just its inserted repeat',()=>{
 const data=initial()
 const id=data.session!.id
 const miss=rateCard(data,id,0,'again',new Date(now),true)
 assert.equal(miss.session!.viewingMiss,true)
 assert.equal(miss.session!.position,0)
 assert.equal(miss.session!.items[5],data.session!.items[0])
 assert.equal(miss.events.length,1)
 assert.equal(rateCard(miss,id,0,'again'),miss)
 const restored=readBackup(writeBackup(miss))
 assert.deepEqual(restored,miss)
 const moved=continueAfterMiss(restored,id,0)
 assert.equal(moved.session!.position,1)
 assert.equal(moved.events.length,1)
 assert.equal(continueAfterMiss(moved,id,0),moved)
 for (const s of [restored,moved]){
  const undo=undoRating(s)
  assert.equal(undo.events.length,0)
  assert.deepEqual(undo.session!.items,data.session!.items)
  assert.equal(undo.session!.position,0)
 }
 const malformed=JSON.parse(writeBackup(restored))
 malformed.data.session.undo.insertedAt=4000
 assert.throws(()=>readBackup(JSON.stringify(malformed)))
})
test('one-card miss stays for reading, finishes, scheduled 10 minutes later',()=>{
 const data=initial()
 const session=data.session!
 session.items=session.items.slice(0,1)
 const miss=rateCard(data,session.id,0,'again',new Date(now),true)
 const done=continueAfterMiss(miss,session.id,0)
 assert.equal(done.session!.position,done.session!.items.length)
 assert.equal(getReviewQueue(done,'due',new Date(now+9*MINUTE)).length,0)
 assert.equal(getReviewQueue(done,'due',new Date(now+10*MINUTE)).length,1)
})
test('curve declines, reaches 90% at the planned interval and differentiates recall histories',()=>{
 assert.equal(retention(0,10),1)
 assert.ok(Math.abs(retention(10,10)-.9)<1e-10)
 assert.ok(retention(1,10)>retention(15,10))
 const miss=entry('again'), hard=entry('hard'),known=entry('known')
 assert.equal(intervalOf(miss),10)
 assert.equal(intervalOf(hard),720)
 assert.equal(intervalOf(known),2*DAY)
 assert.equal(nextReview(miss,'known',now+2*MINUTE).dueAt,miss.dueAt)
 assert.equal(nextReview(miss,'known',now+10*MINUTE).minutes,360)
 const due=Date.parse(known.dueAt)
 assert.ok(nextReview(known,'known',due).minutes>intervalOf(known))
 assert.ok(nextReview(known,'hard',due).minutes<intervalOf(known))
 assert.ok(nextReview({...known,difficulty:9},'known',due).minutes<nextReview(known,'known',due).minutes)
 assert.ok(nextReview(known,'known',due+MINUTE*DAY).minutes>nextReview(known,'known',due).minutes)
 assert.equal(nextReview(known,'again',due).minutes,10)
})
test('earlier backups keep old deadlines until the next rating',()=>{
 const orig=initial()
 const event=entry('known')
 event.ruleVersion=1
 delete event.difficulty
 event.dueAt=new Date(now+3*DAY*MINUTE).toISOString()
 orig.events=[event]
 const restored=readBackup(writeBackup(orig))
 assert.deepEqual(restored,orig)
 const graded=rateCard(restored,restored.session!.id,0,'known',new Date(event.dueAt))
 assert.equal(graded.events[1].ruleVersion,2)
 assert.ok(intervalOf(graded.events[1])>3*DAY)
 assert.deepEqual(undoRating(graded).events,orig.events)
})
test('highest forgetting risk is first even when another card has been overdue longer',()=>{
 const data=initial()
 const easy=entry('known',now-3*DAY*MINUTE)
 const recentMiss=entry('again',now-60*MINUTE)
 recentMiss.target=data.session!.items[1].target
 data.events=[easy,recentMiss]
 const due=getReviewQueue(data,'due',new Date(now))
 assert.equal(due[0].event.rating,'again')
 assert.ok(due[0].recall<due[1].recall)
})
