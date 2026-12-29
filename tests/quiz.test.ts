import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readBackup, writeBackup } from '../src/backup.ts'
import { makeInitialData, demoBook } from '../src/demo.ts'
import { activateSession, isQuiz, quizPurposes, rateCard, resolveItem, undoRating, unfinishedSessions, usesDeck, type Entry } from '../src/model.ts'
import { cet4Id, cet6Id, cetBook } from '../src/pack.ts'
import { checkSpelling, collectWords, exercise, writingRating } from '../src/practice.ts'
import { choiceQuestion, clozePrompt, spellingCue } from '../src/quiz.ts'
import { shiftDay } from '../src/learning.ts'

const now=new Date(2027,0,2,12)
const book=cetBook(cet4Id,[
  ['aeroplane','飞机'],['airplane','飞机'],['auto','汽车'],['automobile','汽车'],
  ['adapt','使适应'],['adopt','采取'],['advice','建议'],['advise','提供意见'],
  ['customer','消费者'],['consumer','消费者'],['vehicle','交通工具，汽车'],
].map(row=>[...row,'','']))
const data={...makeInitialData(),books:[book]}
const rows=collectWords(data,now,'').all

test('spelling distinguishes an ambiguous prompt and accepts common spelling variants',()=>{
  assert.ok(checkSpelling('Airplane','aeroplane'))
  assert.ok(checkSpelling('analyse','analyze'))
  assert.equal(writingRating('realize','realise',true),'hard')
  assert.equal(checkSpelling('automobile','auto'),false)
  assert.equal(checkSpelling('advice','advise'),false)
  assert.equal(spellingCue([book],'airplane','飞机'),'英美拼写均可')
  assert.match(spellingCue([book],'auto','汽车'),/4 个字母/)
  assert.notEqual(spellingCue([book],'customer','消费者'),spellingCue([book],'consumer','消费者'))
  assert.equal(spellingCue([book],'adapt','使适应'),'')
})

test('identical spelling prompts in every built-in book are disambiguated or accept either spelling',()=>{
  const json=(name:string)=>JSON.parse(readFileSync(new URL('../src/'+name+'.json',import.meta.url),'utf8'))
  const books=[json('college').data.books[0],json('textbookB').data.books[0],cetBook(cet4Id,json('cet4')),cetBook(cet6Id,json('cet6'))]
  for (const source of books) {
    const all=collectWords({...data,books:[source]},now,source.id).all
    for (const [meaning,group] of Map.groupBy(all,row=>row.meaning)) {
      if (!meaning || group.length<2) continue
      const seen=new Map<string,string>()
      for (const {word} of group) {
        const hint=spellingCue([source],word,meaning)
        assert.ok(hint,word)
        const previous=seen.get(hint)
        if (previous) assert.ok(checkSpelling(previous,word),word+' / '+previous)
        seen.set(hint,word)
      }
    }
  }
})

test('cloze preserves complete phrases and masks repeated tokens but never substrings',()=>{
  const source=structuredClone(demoBook.entries[0])
  const make=(word:string,en:string):Entry[]=>[{...source,word,senses:[{...source.senses[0],examples:[{en,zh:'',source:''}]}]}]
  assert.equal(clozePrompt(make('adapt','Adapt or adapt again!'))?.prompt,'____ or ____ again!')
  assert.equal(clozePrompt(make('account for','Please account for the difference.'))?.prompt,'Please ____ the difference.')
  assert.equal(clozePrompt(make("don't",'Don’t rush.'))?.prompt,'____ rush.')
  assert.equal(clozePrompt(make('act','Actually, we reacted.')),undefined)
  assert.equal(clozePrompt(make('check','A check-in desk.')),undefined)
  assert.equal(clozePrompt(make('act','Act!')),undefined)
  assert.equal(exercise(rows,'cloze',false,10).items.length,0)
  const examples=collectWords(makeInitialData(),now,'').all
  const item=exercise(examples,'cloze',true,8).items[0]
  const resolved=resolveItem(demoBook,item)
  assert.ok(clozePrompt(resolved.entries,item.senseId))
})

test('choices use the same word bank on resume, exclude overlapping meanings and teach similar spellings',()=>{
  for(const row of rows) for(const mode of ['enZh','zhEn','rapid'] as const) {
    const q=choiceQuestion(book,row.entries,undefined,mode,'seed')!
    assert.equal(q.options.length,4)
    assert.equal(q.answer.key,row.key)
    assert.equal(q.options.filter(o=>o.key===row.key).length,1)
    assert.equal(new Set(q.options.flatMap(o=>o.senses)).size,q.options.flatMap(o=>o.senses).length)
    assert.deepEqual(choiceQuestion(structuredClone(book),row.entries,undefined,mode,'seed'),q)
  }
  const [first]=exercise(rows,'confusable',false,10).items
  const option=choiceQuestion(book,resolveItem(book,first).entries,undefined,'confusable','test')!
  assert.deepEqual(option.options.map(o=>o.word).sort(),['adapt','adopt'])
  assert.equal(choiceQuestion({...book,entries:book.entries.slice(0,2)},[book.entries[0]],undefined,'enZh','x'),undefined)
})

test('all new exercise types can resume after a backup and undo the recorded rating and repeat',()=>{
  let current=makeInitialData()
  const examples=collectWords(current,now,'').all
  for (const mode of quizPurposes) {
    const next=exercise(examples,mode,false,10)
    assert.ok(next.items.length>1,mode)
    assert.equal(usesDeck(next),false)
    assert.equal(isQuiz(next),true)
    current=rateCard(activateSession(current,next),next.id,0,'again',now)
    const restored=readBackup(writeBackup(current))
    assert.equal(restored.session!.position,1)
    assert.deepEqual(undoRating(restored).session!.items,next.items)
  }
  assert.equal(unfinishedSessions(current).length,quizPurposes.length)
})

test('recent mistakes include the last seven local calendar days across the new year, even after correcting',()=>{
  let current=data
  const round=exercise(rows,'spelling',false,4)
  current=activateSession(current,round)
  for (const [index,by] of [-7,-6,-1,0].entries()) {
    current=rateCard(current,round.id,index,'again',shiftDay(now,by))
  }
  const retry=exercise([rows[1]],'spelling',false,1)
  current=rateCard(activateSession(current,retry),retry.id,0,'known',now)
  const lists=collectWords(current,now,book.id)
  assert.equal(lists.mistakes.length,4)
  assert.equal(lists.recent.length,3)
  assert.ok(lists.recent.some(row=>row.key===rows[1].key))
  assert.ok(!lists.recent.some(row=>row.key===rows[0].key))
})
