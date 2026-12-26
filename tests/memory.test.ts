import test from 'node:test'
import assert from 'node:assert/strict'
import { makeInitialData, demoBook } from '../src/demo.ts'
import { nextReview, nextReviewV2, retention, intervalOf, memoryOf, MINUTE, DAY, RULE_VERSION } from '../src/memory.ts'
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
test('FSRS-6 curve reaches 90% at stability and differentiates recall histories',()=>{
 assert.equal(retention(0,10),1)
 assert.ok(Math.abs(retention(10,10)-.9)<1e-10)
 assert.ok(retention(1,10)>retention(15,10))
 const miss=entry('again'), hard=entry('hard'),known=entry('known')
 assert.equal(intervalOf(miss),10)
 assert.equal(intervalOf(hard),1860)
 assert.equal(intervalOf(known),3600)
 assert.equal(miss.ruleVersion,RULE_VERSION)
 assert.ok(miss.stability! < hard.stability! && hard.stability! < known.stability!)
 assert.ok(miss.difficulty! > hard.difficulty! && hard.difficulty! > known.difficulty!)
 assert.deepEqual(memoryOf(known),{stability:known.stability,difficulty:known.difficulty})
 assert.equal(nextReview(miss,'known',now+2*MINUTE).dueAt,miss.dueAt)
 assert.equal(nextReview(miss,'known',now+10*MINUTE).minutes,345)
 assert.equal(nextReview(miss,'hard',now+10*MINUTE).minutes,330)
 const due=Date.parse(known.dueAt)
 assert.equal(nextReview(known,'known',due).minutes,18000)
 assert.ok(nextReview(known,'hard',due).minutes<nextReview(known,'known',due).minutes)
 assert.ok(nextReview({...known,difficulty:9},'known',due).minutes<nextReview(known,'known',due).minutes)
 assert.ok(nextReview(known,'known',due+MINUTE*DAY).minutes>nextReview(known,'known',due).minutes)
 assert.equal(nextReview(known,'again',due).minutes,10)
})
test('a lapse keeps residual stability and mature cards recover faster than a first miss',()=>{
 const first=entry('known')
 const rememberedAt=Date.parse(first.dueAt)
 const remembered={...first,occurredAt:first.dueAt,...nextReview(first,'known',rememberedAt)}
 const lapseAt=Date.parse(remembered.dueAt)
 const lapse=nextReview(remembered,'again',lapseAt)
 assert.equal(lapse.minutes,10)
 assert.ok(lapse.stability! < remembered.stability! && lapse.stability! > entry('again').stability!)
 const lapseEvent={...remembered,occurredAt:new Date(lapseAt).toISOString(),...lapse}
 const recovered=nextReview(lapseEvent,'known',lapseAt+10*MINUTE)
 assert.equal(recovered.minutes,2400)
 assert.ok(recovered.minutes>nextReview(entry('again'),'known',now+10*MINUTE).minutes)
 const twice=nextReview({...entry('again'),occurredAt:new Date(now+10*MINUTE).toISOString(),
   ...nextReview(entry('again'),'again',now+10*MINUTE)},'known',now+20*MINUTE)
 assert.equal(twice.minutes,120)
})
test('earlier backups keep old deadlines until the next rating',()=>{
 const orig=initial()
 const event=entry('known')
 event.ruleVersion=1
 delete event.difficulty
 delete event.stability
 event.dueAt=new Date(now+3*DAY*MINUTE).toISOString()
 orig.events=[event]
 const restored=readBackup(writeBackup(orig))
 assert.deepEqual(restored,orig)
 const graded=rateCard(restored,restored.session!.id,0,'known',new Date(event.dueAt))
 assert.equal(graded.events[1].ruleVersion,RULE_VERSION)
 assert.ok(intervalOf(graded.events[1])>3*DAY)
 assert.deepEqual(undoRating(graded).events,orig.events)
})
test('the v2 rule stays frozen for replaying old sync records',()=>{
 assert.deepEqual(nextReviewV2(undefined,'again',now),{minutes:10,difficulty:7,streak:0,dueAt:new Date(now+10*MINUTE).toISOString()})
 assert.deepEqual(nextReviewV2(undefined,'hard',now),{minutes:720,difficulty:6,streak:0,dueAt:new Date(now+720*MINUTE).toISOString()})
 const known=nextReviewV2(undefined,'known',now)
 assert.equal(known.minutes,2*DAY)
 assert.equal(known.difficulty,4)
 const event={...entry('known'),ruleVersion:2 as const,difficulty:known.difficulty,streak:known.streak,dueAt:known.dueAt}
 delete event.stability
 assert.equal(nextReviewV2(event,'known',now+2*DAY*MINUTE).minutes,7920)
})
test('highest forgetting risk is first even when another card has been overdue longer',()=>{
 const data=initial()
 const easy=entry('known',now-4*DAY*MINUTE)
 const recentMiss=entry('again',now-12*60*MINUTE)
 recentMiss.target=data.session!.items[1].target
 data.events=[easy,recentMiss]
 const due=getReviewQueue(data,'due',new Date(now))
 assert.equal(due[0].event.rating,'again')
 assert.ok(due[0].recall<due[1].recall)
})
