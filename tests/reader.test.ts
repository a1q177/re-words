import test from 'node:test'
import assert from 'node:assert/strict'
import { forecast, sampleCount } from '../src/forecast.ts'
import { makeInitialData } from '../src/demo.ts'
import { mergeData, transferPayload } from '../src/merge.ts'
import { readBackup, writeBackup } from '../src/backup.ts'
import { emptyScope, rateCard, startCards } from '../src/model.ts'
import { estimatedRecall, MINUTE } from '../src/memory.ts'
const now = Date.parse('2026-11-01T00:00:00Z')
function rated() {
  const data=structuredClone(makeInitialData())
  data.session=startCards(data.books[0],emptyScope(data.books[0].id),'word',false)
  return rateCard(data,data.session.id,0,'again',new Date(now))
}
test('forecast models the same starting point, due reviews and skipped practice without recording a simulated score',()=>{
  const data=rated()
  const before=structuredClone(data)
  for(const days of [1,7,30] as const) {
    const result=forecast(data.events,now+15*MINUTE,days)
    assert.equal(result.length,sampleCount+1)
    assert.equal(result[0].studied,result[0].skipped)
    assert.equal(result[0].skipped,estimatedRecall(data.events[0],now+15*MINUTE))
    assert.equal(result.at(-1)!.at,now+(days*1440+15)*MINUTE)
    assert(result.at(-1)!.studied>result.at(-1)!.skipped)
    assert(result.every(r=>r.studied<=1 && r.skipped>0 && r.studied>=r.skipped))
  }
  assert.deepEqual(data,before)
})
test('the empty chart is an example and leaves the actual history empty',()=>{
  const events: []=[]
  const points=forecast(events,now,7)
  assert.equal(points[0].studied,1)
  assert(points.at(-1)!.skipped < points.at(-1)!.studied)
  assert.equal(events.length,0)
})
test('bookmarks, highlights and notes round-trip, transfer and respect competing edits',()=>{
  const original=rated(), annotated=structuredClone(original)
  const mark={star:true,note:'留意词性',color:'gold' as const,changed:new Date(now).toISOString()}
  annotated.books[0].entries[0].mark=mark
  assert.deepEqual(readBackup(writeBackup(annotated)),annotated)
  const merged=mergeData(original,readBackup(transferPayload(annotated))).data
  assert.deepEqual(merged.books[0].entries[0].mark,mark)
  const other=structuredClone(merged)
  other.books[0].entries[0].mark={...mark,changed:new Date(now+1000).toISOString(),note:'新例句'}
  const result=mergeData(merged,other)
  assert.equal(result.conflicts,1)
  assert.deepEqual(result.data.books[0].entries[0].mark,mark)
  assert.throws(()=>readBackup(writeBackup(annotated).replace('"gold"', '"unknown"')))
})

