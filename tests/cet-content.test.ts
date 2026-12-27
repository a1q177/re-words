import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { readBackup, writeBackup } from '../src/backup.ts'
import { emptyScope, startCards } from '../src/model.ts'
import type { Data } from '../src/model.ts'
import { cet4Id, cet6Id, cetBook, needsCetContent, withCetContent } from '../src/pack.ts'
import { pronunciationSources } from '../src/pronunciation.ts'
import type { CetContent } from '../src/pack.ts'

const read = (name:string) => JSON.parse(readFileSync(new URL('../src/'+name+'.json', import.meta.url),'utf8'))
const dictionary: CetContent = { examples:read('cetExamples'), hints:read('cetHints') }

test('both CET books have playable bilingual examples and mnemonics for every entry', () => {
  const heads = new Set<string>()
  for (const [id, file, count] of [[cet4Id,'cet4',3848],[cet6Id,'cet6',5407]] as const) {
    const book = withCetContent(cetBook(id,read(file)), dictionary)
    const cards = startCards(book,emptyScope(book.id),'example',false).items
    assert.equal(cards.length,count)
    assert.ok(cards.every(item => item.target.kind === 'sense' && item.senseId))
    for (const entry of book.entries) {
      const { word } = entry
      heads.add(word)
      const { examples, mnemonic } = entry.senses[0]
      assert.equal(examples.length,1,word)
      const [{ en, zh, source }] = examples
      assert.ok(source.trim(),word)
      assert.match(zh,/\p{Script=Han}/u,word)
      assert.match(mnemonic,/\p{Script=Han}/u,word)
      assert.ok(en.includes(' ') && pronunciationSources(en).length && pronunciationSources(word).length, word)
      assert.match(en, new RegExp('(?<![a-z])'+RegExp.escape(word)+'(?![a-z])','i'), word)
    }
  }
  assert.equal(heads.size,5802)
  for (const table of Object.values(dictionary)) assert.deepEqual(new Set(Object.keys(table)),heads)
})

test('upgrading older CET entries preserves edits and never restores intentionally cleared content', () => {
  const book = cetBook(cet4Id,read('cet4').slice(0,5))
  const [one,two,three,four] = book.entries
  one.senses[0].mnemonic = '我自己写的提示'
  one.mark = {star:true,color:'mint',note:'明天再看',changed:new Date().toISOString()}
  two.senses[0].examples = [{en:'My example.',zh:'我的例句。',source:'笔记'}]
  three.word = 'custom spelling'
  four.senses[0].id = 'custom-sense'
  const before = startCards(book,emptyScope(book.id),'word',true)
  const upgraded = withCetContent(book,dictionary)
  assert.ok(needsCetContent(book))
  assert.ok(!needsCetContent(upgraded))
  assert.equal(upgraded.entries[0].senses[0].mnemonic,one.senses[0].mnemonic)
  assert.deepEqual(upgraded.entries[0].mark,one.mark)
  assert.equal(upgraded.entries[0].senses[0].examples.length,1)
  assert.equal(one.senses[0].examples.length,0)
  assert.deepEqual(upgraded.entries[1].senses[0].examples,two.senses[0].examples)
  assert.ok(upgraded.entries[1].senses[0].mnemonic)
  assert.deepEqual(upgraded.entries.slice(2,4),book.entries.slice(2,4))
  assert.deepEqual(startCards(upgraded,emptyScope(book.id),'word',true).items,before.items)
  upgraded.entries[4].senses[0].mnemonic=''
  upgraded.entries[4].senses[0].examples=[]
  const saved: Data = { books:[upgraded],events:[],session:before,settings:{mask:false,mnemonics:true} }
  const restored = readBackup(writeBackup(saved)).books[0]
  assert.equal(withCetContent(restored,dictionary),restored)
  assert.deepEqual(restored,upgraded)
  assert.throws(() => withCetContent(book,{examples:{},hints:{}}))
})

test('every borrowed sentence links to both authors in the bundled credits', () => {
  const notice = readFileSync(new URL('../public/CET-EXAMPLES.txt',import.meta.url),'utf8')
  const credits = new Set([...notice.matchAll(/tatoeba\.org #(\d+) \(.+?\) & #(\d+) \(.+?\)/g)]
    .map(([,en,zh]) => 'Tatoeba #'+en+' · #'+zh))
  const borrowed = new Set(Object.values(dictionary.examples).map(item => item[2]).filter(source => source !== '自编例句'))
  const textbook = readBackup(readFileSync(new URL('../src/textbookB.json', import.meta.url), 'utf8')).books[0]
  for (const entry of textbook.entries) for (const sense of entry.senses) {
    for (const { source } of sense.examples) if (source !== '自编例句') borrowed.add(source)
  }
  assert.ok(credits.size > 0)
  assert.equal(credits.size, borrowed.size)
  for (const source of borrowed) assert.ok(credits.has(source),source)
})
