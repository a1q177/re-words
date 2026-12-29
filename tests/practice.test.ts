import test from 'node:test'
import assert from 'node:assert/strict'
import { readBackup, writeBackup } from '../src/backup.ts'
import { makeInitialData } from '../src/demo.ts'
import { activateSession, rateCard, startReview, undoRating, unfinishedSessions } from '../src/model.ts'
import { checkSpelling, collectWords, exercise, writingRating } from '../src/practice.ts'
import { saveDefinition } from '../src/searchBooks.ts'

const now=new Date('2026-10-01T10:00:00Z')

test('practice pools keep source books separate and include only bookmarked chapters',()=>{
  const data=structuredClone(makeInitialData())
  const [one,two]=data.books[0].entries.filter(e=>e.word==='account for')
  two.mark={changed:now.toISOString(),note:'',color:'',star:true}
  data.books=saveDefinition(data.books,'account for',[{pos:'v.',text:'explain',example:''}],new Date(now.getTime()+200))
  const rows=collectWords(data,now,'')
  assert.equal(rows.starred.length,2)
  assert.deepEqual(rows.starred.map(r=>r.book.id),data.books.map(b=>b.id).reverse())
  assert.deepEqual(rows.starred[1].entries,[two])
  assert.deepEqual(rows.all.find(r=>r.word==='account for')!.entries,[one,two])
  assert.equal(collectWords(data,now,data.books[0].id).starred.length,1)
  assert.equal(exercise(rows.starred,'starred',false,1).items[0].target.bookId,data.books[1].id)
})

test('mistakes are ranked by total misses and preserve the last missed sense through scoring and undo',()=>{
  const original=makeInitialData(),book=original.books[0]
  const e=book.entries.find(e=>e.senses.length>1)!
  const id=e.senses[1].id
  const sense={entryIds:[e.id],target:{bookId:book.id,kind:'sense' as const,id},senseId:id}
  const [first]=collectWords(original,now,'').all
  let data=original
  for(const [i,item] of [first.item,sense,sense].entries()){
    const round=startReview([item],'test')
    data=rateCard(activateSession(data,round),round.id,0,'again',new Date(now.getTime()+i))
  }
  const rows=collectWords(data,now,'').mistakes
  assert.deepEqual(rows.map(r=>r.misses),[2,1])
  assert.equal(rows[0].meaning,e.senses[1].zh)
  const session=exercise(rows,'spelling',false,2)
  assert.deepEqual(session.items[0],sense)
  const after=rateCard(activateSession(data,session),session.id,0,'again',new Date(now.getTime()+10))
  assert.deepEqual(after.events.at(-1)?.target,sense.target)
  assert.equal(after.session?.items.length,3)
  const undone=undoRating(after)
  assert.equal(undone.session?.position,0)
  assert.deepEqual(undone.events,data.events)
  assert.equal(undone.session?.items.length,2)
})

test('dictation, spelling and flashcard rounds resume independently after backup',()=>{
  let data=makeInitialData()
  const rows=collectWords(data,now,'').all
  for(const mode of ['dictation','spelling','mistakes','starred'] as const){
    const session=exercise(rows,mode,true,10)
    data=rateCard(activateSession(data,session),session.id,0,'known',now)
  }
  const rounds=unfinishedSessions(readBackup(writeBackup(data)))
  assert.equal(rounds.length,4)
  assert.ok(rounds.every(s=>s.position===1 && s.items.length===10))
  assert.deepEqual(rounds,unfinishedSessions(data))
})

test('spelling accepts case, smart quotes, full-width letters and extra spaces but requires all letters',()=>{
  assert.ok(checkSpelling(' Ｄon’t   forget  ',"don't forget"))
  assert.equal(checkSpelling('forget','forget it'),false)
  assert.equal(checkSpelling('',''),false)
  assert.equal(checkSpelling('re-tain','retain'),false)
})

test('correcting a revealed answer does not inflate independent recall',()=>{
  assert.equal(writingRating('adapt','adapt',false),'known')
  assert.equal(writingRating('adapt','adapt',true),'hard')
  assert.equal(writingRating('adopt','adapt',true),'again')
  assert.equal(writingRating('','adapt',false),'again')
})
