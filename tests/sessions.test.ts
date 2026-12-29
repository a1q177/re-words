import test from 'node:test'
import assert from 'node:assert/strict'
import { activateSession, canResumeSelfTest, emptyScope, removeBook, sessionKey, sessionTimes, sharedPurposes, startReview, unfinishedSessions, rateCard, startCards, startReading } from '../src/model.ts'
import type { Data } from '../src/model.ts'
import { cet4Id, cetBook } from '../src/pack.ts'
import { demoBook, makeInitialData } from '../src/demo.ts'
import { readBackup, writeBackup } from '../src/backup.ts'
import { mergeData, transferPayload } from '../src/merge.ts'

function cardDataAt(position = 2): { data: Data; cards: ReturnType<typeof startCards> } {
  const cards = startCards(demoBook, emptyScope(demoBook.id), 'word', false)
  let data: Data = { ...makeInitialData(), session: cards }
  const now = new Date('2026-01-04T12:00:00.000Z')
  for (let at = 0; at < position; at++) data = rateCard(data, cards.id, at, 'known', now)
  return { data, cards: data.session! }
}

test('switching from cards to the book parks the exact in-progress card session', () => {
  const { data, cards } = cardDataAt(2)
  assert.equal(cards.position, 2)
  const reading = startReading(demoBook, emptyScope(demoBook.id), false)
  const switched = activateSession(data, reading)
  assert.strictEqual(switched.session, reading)
  assert.strictEqual(switched.paused, cards)
  assert.equal(switched.paused?.position, 2)
  assert.equal(switched.events.length, 2, 'parking does not undo or duplicate reviews')
  assert.deepEqual(readBackup(writeBackup(switched)), switched)

  // Returning through the resume action swaps the two sessions back intact.
  const back = activateSession(switched, cards)
  assert.strictEqual(back.session, cards)
  assert.strictEqual(back.paused, reading)
  assert.equal(back.session?.position, 2)
  assert.equal(back.events.length, 2)
  assert.deepEqual(readBackup(writeBackup(back)), back)
})

test('a finished session is not parked, and a new session replaces only the old same-mode one', () => {
  const { data, cards } = cardDataAt(0)
  const finished = { ...cards, position: cards.items.length }
  const reading = startReading(demoBook, emptyScope(demoBook.id), false)
  const afterFinished = activateSession({ ...data, session: finished }, reading)
  assert.equal(afterFinished.session, reading)
  assert.equal('paused' in afterFinished, false)

  const parked = activateSession(data, reading) // session=reading, paused=cards
  const freshCards = startCards(demoBook, emptyScope(demoBook.id), 'word', false)
  const fresh = activateSession(parked, freshCards)
  assert.strictEqual(fresh.session, freshCards)
  assert.strictEqual(fresh.paused, reading, 'starting a fresh card round keeps the other-mode session')
  assert.notEqual(fresh.paused?.id, cards.id)
})

test('paused sessions survive backup, transfer payload and merge validation', () => {
  const { data } = cardDataAt(2)
  const reading = startReading(demoBook, emptyScope(demoBook.id), false)
  const local: Data = { ...activateSession(data, reading), sessionUpdatedAt: '2026-01-04T12:01:00.000Z' }
  const roundTrip = readBackup(writeBackup(local))
  assert.strictEqual(roundTrip.paused?.mode, 'cards')
  assert.equal(roundTrip.paused?.position, 2)
  const wire = readBackup(transferPayload(local))
  assert.equal(wire.paused?.id, local.paused?.id)
  assert.equal(wire.paused?.position, 2)
  const merged = mergeData(local, makeInitialData()).data
  assert.equal(merged.session?.mode, 'book')
  assert.equal(merged.paused?.id, local.paused?.id)
  assert.equal(merged.paused?.position, 2)
  assert.deepEqual(readBackup(writeBackup(merged)), merged)
})

test('validation rejects a torn or shadow copy of a paused session', () => {
  const { data } = cardDataAt(2)
  const switched = activateSession(data, startReading(demoBook, emptyScope(demoBook.id), false))
  const broken = JSON.parse(writeBackup(switched)) as { data: Data }
  broken.data.paused!.items[0].entryIds = ['missing-entry']
  assert.throws(() => readBackup(JSON.stringify(broken)), /不完整/)
  const shadow = JSON.parse(writeBackup(switched)) as { data: Data }
  shadow.data.paused!.id = shadow.data.session!.id
  assert.throws(() => readBackup(JSON.stringify(shadow)), /不完整/)
  const orphan = JSON.parse(writeBackup(switched)) as { data: Data }
  orphan.data.session = null
  assert.throws(() => readBackup(JSON.stringify(orphan)), /不完整/)
})

test('sync keeps independent tasks, using per-task timestamps to compare paused and active positions',()=>{
  const {data,cards}=cardDataAt()
  const earlier='2026-12-28T12:10:00.000Z', later='2026-12-28T12:20:00.000Z'
  const reading=startReading(demoBook, emptyScope(demoBook.id))
  const local={...data,sessionUpdatedAt:earlier}
  const remote={...makeInitialData(),session:reading,sessionUpdatedAt:later}
  const result=mergeData(local,remote).data
  assert.deepEqual(result.session,reading)
  assert.deepEqual(result.paused,cards)
  assert.deepEqual(result.taskTimes,{[sessionKey(reading)]:later,[sessionKey(cards)]:earlier})
  assert.deepEqual(mergeData(remote,local).data.paused,cards)
  assert.deepEqual(readBackup(transferPayload(result)).taskTimes,result.taskTimes)
  const finished={...result,paused:undefined,taskTimes:{book:later,cards:later}}
  assert.equal(mergeData(finished,local).data.paused,undefined)
  const intermediate={...local,session:{...cards,shuffled:true},sessionUpdatedAt:'2026-12-28T12:15:00.000Z'}
  const combined=mergeData(intermediate,result).data
  assert.deepEqual(combined.session,reading)
  assert.deepEqual(combined.paused,intermediate.session)
  assert.deepEqual(mergeData(result,intermediate).data.paused,combined.paused)
  assert.throws(()=>readBackup(writeBackup({...result,taskTimes:{daily:'bad'}})))
})

test('covers follow the newest edit or reset and only accept supported embedded images',()=>{
  const a=structuredClone(makeInitialData()), b=structuredClone(a)
  a.books[0].cover={changed:'2026-12-27T00:00:00Z',color:'sea',label:'词汇'}
  b.books[0].cover={changed:'2026-12-28T00:00:00Z',image:'data:image/jpeg;base64,/9j/2Q=='}
  assert.deepEqual(readBackup(writeBackup(a)).books[0].cover,a.books[0].cover)
  const remote=readBackup(transferPayload(b))
  assert.deepEqual(mergeData(a,remote).data.books[0].cover,b.books[0].cover)
  assert.deepEqual(mergeData(remote,a).data.books[0].cover,b.books[0].cover)
  a.books[0].cover={changed:'2026-12-29T00:00:00Z'}
  assert.deepEqual(mergeData(remote,a).data.books[0].cover,a.books[0].cover)
  for (const image of ['https://example.com/a.jpg','data:image/svg+xml;base64,AA==','data:image/jpeg;base64,'+'A'.repeat(160000)]) {
    a.books[0].cover.image=image
    assert.throws(()=>readBackup(writeBackup(a)))
  }
})

const four = cetBook(cet4Id,[['abandon','放弃','',''],['zero','零','','']])
const both: Data = {...makeInitialData(),books:[demoBook,four]}
const firstTime = '2026-12-28T00:00:00.000Z', secondTime = '2026-12-29T00:00:00.000Z'

test('reading, practice, difficult and daily queues persist per book alongside independent cross-book exercises',()=>{
  let data=both
  for (const book of both.books) {
    const scope=emptyScope(book.id)
    const cards=startCards(book,scope,'word',false)
    data=activateSession(data,{...startReading(book,scope),position:1})
    data=activateSession(data,cards)
    data=activateSession(data,{...startCards(book,scope,'word',true),purpose:'daily'})
    data=activateSession(data,{...startReview(cards.items,'Difficult'),purpose:'difficult'})
  }
  const items=both.books.flatMap(book=>startReading(book,emptyScope(book.id)).items)
  data=activateSession(data,startReview(items,'All'))
  for (const purpose of sharedPurposes) data=activateSession(data,{...startReview(items,purpose),purpose})
  const tasks=unfinishedSessions(data)
  assert.equal(tasks.length,9 + sharedPurposes.length)
  assert.equal(new Set(tasks.map(sessionKey)).size,tasks.length)
  assert.deepEqual(readBackup(writeBackup(data)),data)
  const remote=readBackup(transferPayload(data))
  assert.deepEqual(unfinishedSessions(mergeData(both,remote).data),tasks)
  const replaced=activateSession(data,startReading(four,emptyScope(four.id)))
  assert.equal(unfinishedSessions(replaced).length,tasks.length)
  assert.equal(unfinishedSessions(replaced).find(s=>s.mode==='book' && s.scope?.bookId===demoBook.id)?.position,1)
})

test('newer progress in another book cannot overwrite an older reading position, including v1.2 clocks',()=>{
  const reading = {...startReading(demoBook,emptyScope(demoBook.id)),position:3}
  const other = {...startReading(four,emptyScope(four.id)),position:1}
  const local={...both,session:reading,taskTimes:{book:firstTime}}
  const remote={...both,session:other,taskTimes:{book:secondTime}}
  const merged=mergeData(local,remote).data
  assert.deepEqual(unfinishedSessions(merged),[other,reading])
  assert.deepEqual(unfinishedSessions(mergeData(remote,local).data),[other,reading])
  assert.deepEqual(sessionTimes(merged),{[sessionKey(reading)]:firstTime,[sessionKey(other)]:secondTime})
  const deleted=removeBook(merged,demoBook.id,new Date(secondTime))
  assert.deepEqual(unfinishedSessions(mergeData(deleted,local).data),[other])
  assert.deepEqual(unfinishedSessions(mergeData(local,deleted).data),[other])
  const finished={...both,session:other,taskTimes:{[sessionKey(reading)]:secondTime,[sessionKey(other)]:secondTime}}
  assert.deepEqual(unfinishedSessions(mergeData(finished,local).data),[other])
})

test('a self-test never resumes the daily queue or silently switches the reading scope',()=>{
  const scope={...emptyScope(demoBook.id),unit:'U2'}
  const reading=startReading(demoBook,scope)
  const cards=startCards(demoBook,scope,'example',false)
  assert.ok(canResumeSelfTest(reading,cards))
  assert.ok(!canResumeSelfTest(reading,{...cards,purpose:'daily'}))
  assert.ok(!canResumeSelfTest(reading,{...cards,scope:{...scope,unit:'U1'}}))
  assert.ok(!canResumeSelfTest(reading,{...cards,scope:{...scope,markedOnly:true}}))
  assert.ok(!canResumeSelfTest({...reading,extraSenseIds:['addition']},cards))
})

test('a completed task wins a sync tie even when the old position sorts later as text',()=>{
  const reading = startReading(demoBook,emptyScope(demoBook.id))
  const items = Array.from({length:10},()=>reading.items[0])
  const before = {...both,session:{...reading,items,position:9},sessionUpdatedAt:firstTime}
  const after = {...before,session:{...reading,items,position:10}}
  assert.deepEqual(unfinishedSessions(mergeData(before,after).data),[])
  assert.deepEqual(unfinishedSessions(mergeData(after,before).data),[])
})
