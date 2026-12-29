import test from 'node:test'
import assert from 'node:assert/strict'
import { readBackup, readImport, writeBackup } from '../src/backup.ts'
import { makeInitialData } from '../src/demo.ts'
import { mergeData, resolveDifferences, transferPayload } from '../src/merge.ts'
import { mergeMarks, updateMark } from '../src/marks.ts'
import { backupDue, ratingsSince } from '../src/syncStatus.ts'
import { emptyScope, rateCard, startCards } from '../src/model.ts'

const first = '2026-01-01T00:00:00Z', next = '2026-01-03T00:00:00Z', last = '2026-01-08T00:00:00Z'
const base = { star:false, color:'' as const, note:'', changed:first }

test('a later bookmark does not erase an independent note or highlight, including legacy marks',()=>{
  const note = {...base,note:'我的批注',color:'mint' as const}
  const star = {...base,star:true,changed:next}
  for (const mark of [mergeMarks(note,star),mergeMarks(star,note)]) {
    assert.equal(mark!.note,note.note)
    assert.equal(mark!.star,true)
    assert.equal(mark!.color,note.color)
  }
  const removed = updateMark(note,base,next)
  const starred = updateMark(note,{...note,star:true},last)
  assert.equal(starred.times?.note,first)
  assert.equal(starred.times?.star,last)
  assert.equal(removed.times?.note,next)
  for (const mark of [mergeMarks(removed,starred),mergeMarks(starred,removed)]) {
    assert.equal(mark!.star,true)
    assert.equal(mark!.note,'')
    assert.equal(mark!.color,'')
  }
  const data=structuredClone(makeInitialData())
  data.books[0].entries[0].mark=starred
  assert.deepEqual(readBackup(transferPayload(data)).books[0].entries[0].mark,starred)
  starred.times!.star='invalid'
  assert.throws(()=>readBackup(writeBackup(data)))
})

test('choosing a remote entry leaves other local conflicts, source data and independent marks intact',()=>{
  const a=structuredClone(makeInitialData()),b=structuredClone(a)
  const [own,second]=a.books[0].entries, [remote,other]=b.books[0].entries
  own.source={name:'words.txt',line:1,raw:'x'}
  own.mark={...base,note:'本机',star:true}
  remote.mark={...base,note:'对端',color:'mint',changed:next}
  remote.senses[0].zh='远端内容'
  other.chapter='U999'
  const preview=mergeData(a,b)
  assert.equal(preview.conflicts,2)
  assert.equal(preview.data.books[0].entries[0].mark!.note,'本机')
  const result=resolveDifferences(preview.data,preview.differences,new Set([own.id]))
  const [combined,preserved]=result.books[0].entries
  assert.equal(combined.source,own.source)
  assert.equal(combined.mark!.note,'对端')
  assert.equal(combined.mark!.star,true)
  assert.equal(combined.mark!.color,'mint')
  assert.equal(combined.senses[0].zh,'远端内容')
  assert.equal(preserved.chapter,second.chapter)
  assert.deepEqual(readBackup(writeBackup(result)).books,result.books)
})

test('new and legacy sync files remain merge-only even when opened from the backup picker',()=>{
  const data=makeInitialData()
  const parsed=JSON.parse(transferPayload(data))
  assert.equal(parsed.purpose,'sync')
  assert.equal(readImport(JSON.stringify({...parsed,exportedAt:next})).sync,true)
  delete parsed.purpose
  assert.equal(readImport(JSON.stringify(parsed)).sync,true)
  assert.equal(readImport(writeBackup(data)).sync,false)
})

test('weekly export reminder starts after seven days and counts only post-sync ratings',()=>{
  const data=structuredClone(makeInitialData()),book=data.books[0]
  book.createdAt=first
  assert.equal(backupDue(data,Date.parse(last)-1,''),false)
  assert.equal(backupDue(data,Date.parse(last),''),true)
  assert.equal(backupDue(data,Date.parse(last),next),false)
  assert.equal(backupDue({...data,books:[]},Date.parse(last),first),false)
  data.session=startCards(book,emptyScope(book.id),'word',false)
  const once=rateCard(data,data.session.id,0,'known',new Date(first))
  const twice=rateCard(once,data.session.id,1,'known',new Date(last))
  assert.equal(ratingsSince(twice,next),1)
  assert.equal(ratingsSince(twice,last),0)
})
