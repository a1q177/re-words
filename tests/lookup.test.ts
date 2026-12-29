import test from 'node:test'
import assert from 'node:assert/strict'
import { basicMeaning, lookupEnglish, searchBooks, suggestions, saveDefinition, onlineBookId } from '../src/searchBooks.ts'
import { cet4Id, cet6Id, cetBook } from '../src/pack.ts'
import { emptyScope, startCards, startReading, studyOrder } from '../src/model.ts'
import { makeInitialData } from '../src/demo.ts'
import { readBackup, writeBackup } from '../src/backup.ts'
import { lookupScroll } from '../src/gesture.ts'

test('touch lookup waits for a deliberate scroll and stays folded through small reversals',()=>{
  let scrolled=false
  const states=[0,12,35,36,33,18,7,6,10,-40].map(y=>{
    scrolled=lookupScroll(y,true,scrolled,null).scrolled
    return scrolled
  })
  assert.deepEqual(states,[false,false,false,true,true,true,true,false,false,false])
  assert.equal(lookupScroll(18,false,false,null).scrolled,true)
})

test('lookup measures editing travel from the tap, ignoring bounce above the page',()=>{
  assert.equal(lookupScroll(-50,true,false,0).dismiss,false)
  assert.equal(lookupScroll(112,true,true,80).dismiss,false)
  assert.equal(lookupScroll(116,true,true,80).dismiss,true)
  assert.equal(lookupScroll(44,true,true,80).dismiss,true)
  assert.equal(lookupScroll(200,true,true,null).dismiss,false)
})

const first = cetBook(cet4Id, [['retainable','可保留的','',''],['pre-retain','预留','',''],['recall','想起','','']])
const second = cetBook(cet6Id, [['retain','保留','',''],["don't forget",'别忘了','','']])
const entry = first.entries[2]
entry.senses.push({...entry.senses[0], id:'extra', origin:'supplement', en:'to retain a memory', zh:'记得'})

test('search ranks exact matches, prefix, substring and meanings across books without modifying them',()=>{
  const books = [first,second]
  const before = structuredClone(books)
  const hits = searchBooks(books,' ＲＥＴＡＩＮ ')
  assert.deepEqual(hits.map(h=>h.entry.word),['retain','retainable','pre-retain','recall'])
  assert.equal(hits[0].book.id,cet6Id)
  assert.equal(hits[3].meaning,'to retain a memory')
  assert.equal(searchBooks(books,'记得')[0].entry.id,entry.id)
  assert.equal(searchBooks(books,'don’t  forget')[0].book.id,cet6Id)
  assert.deepEqual(searchBooks(books,' '),[])
  assert.deepEqual(books,before)
})

test('floating lookup caps distinct headwords but still prefers exact matches from later books',()=>{
  const many=cetBook(cet4Id,['retains','retained','retaining','retainer','retainable'].map(w=>[w,'保留','','']))
  const books=[first,many,second]
  assert.deepEqual(searchBooks(books,'retain',true).map(hit=>hit.entry.word),['retain','retainable','retains','retained'])
  assert.equal(searchBooks(books,'保留',true).length,4)
  assert.equal(searchBooks(books,'retainable',true).length,1)
  assert.equal(searchBooks(books,'retainable').length,2)
  assert.deepEqual(searchBooks(books,'  ',true),[])
})

test('a bookmarked scope applies to both study modes and survives backups',()=>{
  const book=structuredClone(first)
  const mark = {star:true,note:'',color:'' as const,changed:new Date().toISOString()}
  book.entries[0].mark=mark
  book.entries[2].mark={...mark,star:false,note:'用法'}
  const scope={...emptyScope(book.id),markedOnly:true}
  const session=studyOrder(startCards(book,scope,'word',false),true)
  assert.deepEqual(session.items.map(i=>i.target.id).sort(),['recall','retainable'])
  assert.equal(startReading(book,{...scope,letter:'R',search:'想起'}).items.length,1)
  assert.equal(startReading(book,emptyScope(book.id)).items.length,3)
  const data={...makeInitialData(),books:[book],session}
  assert.deepEqual(readBackup(writeBackup(data)).session,session)
})

test('online lookup handles missing words, malformed data and network failures separately',async t=>{
  const signal = new AbortController().signal
  const fetcher=t.mock.method(globalThis,'fetch',async()=>Response.json([{meanings:[
    {partOfSpeech:'verb',definitions:[{definition:'to keep',example:'Keep it.'},{definition:42}]}]}]))
  await assert.rejects(lookupEnglish('中文',signal))
  assert.equal(fetcher.mock.callCount(),0)
  assert.deepEqual(await lookupEnglish('Retain',signal),[{pos:'verb',text:'to keep',example:'Keep it.'}])
  assert.deepEqual(fetcher.mock.calls[0].arguments,['https://api.dictionaryapi.dev/api/v2/entries/en/retain',
    {signal,credentials:'omit',referrerPolicy:'no-referrer'}])
  fetcher.mock.mockImplementation(async()=>new Response(null,{status:404}))
  assert.deepEqual(await lookupEnglish('zzzzz',signal),[])
  fetcher.mock.mockImplementation(async()=>Response.json([{}]))
  await assert.rejects(lookupEnglish('test',signal))
  fetcher.mock.mockImplementation(async()=>new Response(null,{status:503}))
  await assert.rejects(lookupEnglish('test',signal))
})

test('suggest common lemmas and one-edit alternatives without replacing exact results',()=>{
  for (const [query,word] of [['went','go'],['children','child'],['swimming','swim'],['studied','study'],
    ['retained','retain'],['reatin','retain'],['retai','retain'],['retaain','retain'],['retajn','retain']]) {
    assert.ok(suggestions([first,second],query).includes(word),query)
  }
  assert.deepEqual(suggestions([second],'retain'),[])
  assert.deepEqual(suggestions([second],'中文'),[])
  assert.match(basicMeaning('GO')!,/去/)
})

test('online definitions can be bookmarked, edited, unstarred and saved again without data loss',()=>{
  const defs=[{pos:'verb',text:'keep',example:'We retain some water.'}]
  const books=saveDefinition([first],'RETAIN',defs)
  const b=books[1], e=b.entries[0]
  assert.equal(b.id,onlineBookId)
  assert.equal(e.mark?.star,true)
  assert.equal(searchBooks(books,'keep')[0].entry.word,'retain')
  assert.equal(saveDefinition(books,'retain',defs),books)
  e.mark={...e.mark!,star:false,note:'test'}
  e.senses[0].zh='留存'
  const restored=saveDefinition(books,'retain',defs)
  assert.equal(restored[1].entries.length,1)
  assert.equal(restored[1].entries[0].senses[0].zh,'留存')
  assert.equal(restored[1].entries[0].mark?.note,'test')
  assert.ok(restored[1].entries[0].mark?.star)
  restored[1].entries[0].word='keep'
  const after=saveDefinition(restored,'retain',defs)
  assert.equal(after[1].entries.length,2)
  assert.deepEqual(readBackup(writeBackup({...makeInitialData(),books:after})).books,after)
})
