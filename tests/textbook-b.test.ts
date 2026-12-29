import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { readBackup, writeBackup } from '../src/backup.ts'
import { makeInitialData } from '../src/demo.ts'
import { activateSession, emptyScope, getReviewQueue, rateCard, resolveItem, startCards, startReading } from '../src/model.ts'
import { installBook, textbookBId } from '../src/pack.ts'
import { previewImport, validChapter } from '../src/importer.ts'
import { pronunciationSources } from '../src/pronunciation.ts'

const pack = readBackup(readFileSync(new URL('../src/textbookB.json', import.meta.url), 'utf8'))
const book = pack.books[0]
const scope = emptyScope(textbookBId)

test('textbook B contains all 50 lessons without scans or personal progress', () => {
  assert.equal(pack.books.length, 1)
  assert.equal(book.id, textbookBId)
  assert.equal(pack.session, null)
  assert.equal(pack.events.length, 0)
  assert.ok(!pack.settings.plan && !pack.revoked?.length)
  assert.ok(book.entries.every(e => !e.source && !e.mark))
  assert.equal(book.entries.length, 1427)
  assert.equal(startReading(book, scope).items.length, 1346)
  const lessons = Array.from({ length: 10 }, (_, i) =>
    ['L1', 'L2', 'TA', 'TB', 'TC'].map(part => 'U' + (i + 1) + part)).flat()
  assert.deepEqual(new Set(book.entries.map(e => e.chapter)), new Set(lessons))
  const first = startReading(book, { ...scope, unit: 'U1' })
  assert.deepEqual(new Set(first.items.flatMap(item => item.entryIds)),
    new Set(book.entries.filter(e => /^U1[LT]/.test(e.chapter)).map(e => e.id)))
})

test('each textbook B entry has a gloss, IPA, mnemonic and playable bilingual example', () => {
  const cards = startCards(book, scope, 'example', false)
  assert.equal(cards.items.length, book.entries.length)
  assert.ok(cards.items.every(item => item.target.kind === 'sense' && item.senseId))
  for (const { word, senses } of book.entries) {
    assert.ok(pronunciationSources(word).length, word)
    for (const sense of senses) {
      assert.match(sense.zh, /\p{Script=Han}/u, word)
      assert.ok(sense.ipa.trim(), word)
      assert.match(sense.mnemonic, /\p{Script=Han}/u, word)
      assert.ok(sense.examples.length, word)
      for (const { en, zh, source } of sense.examples) {
        assert.ok(source.trim() && /[a-z]/i.test(en) && pronunciationSources(en).length, word)
        assert.match(zh, /\p{Script=Han}/u, word)
      }
    }
  }
})

test('textbook B installs once alongside the original textbook and keeps edits local', () => {
  const college = readBackup(readFileSync(new URL('../src/college.json', import.meta.url), 'utf8')).books[0]
  const saved = installBook(makeInitialData(), college)
  const session = startCards(college, emptyScope(college.id), 'word', false)
  const before = rateCard(activateSession(saved, session), session.id, 0, 'known')
  const next = installBook(before, book)
  assert.deepEqual(next.books.map(b => b.id), [...before.books.map(b => b.id), textbookBId])
  assert.equal(next.events, before.events)
  assert.equal(next.session, before.session)
  assert.deepEqual(next.settings, before.settings)
  next.books.at(-1)!.entries[0].senses[0].mnemonic = '个人助记'
  assert.notEqual(book.entries[0].senses[0].mnemonic, '个人助记')
  assert.equal(installBook(next, book), next)
  assert.deepEqual(readBackup(writeBackup(next)), next)
})

test('a repeated phrase keeps its selected lesson and sense in review after backup', () => {
  const search = 'turn out'
  const reading = startReading(book, { ...scope, search })
  assert.equal(reading.items.length, 1)
  assert.equal(reading.items[0].entryIds.length, 2)
  const cards = startCards(book, { ...scope, search, unit: 'U10TC' }, 'example', false)
  assert.equal(cards.items.length, 1)
  const saved = installBook(makeInitialData(), book)
  const rated = rateCard(activateSession(saved, cards), cards.id, 0, 'again')
  const restored = readBackup(writeBackup(rated))
  const due = getReviewQueue(restored, 'due', new Date(restored.events[0].dueAt))
  assert.deepEqual(due.map(row => row.item), cards.items)
  const restoredBook = restored.books.find(b => b.id === textbookBId)!
  const { entries, sense } = resolveItem(restoredBook, due[0].item)
  assert.equal(entries[0].chapter, 'U10TC')
  assert.match(sense!.zh, /生产|制造/)
})

test('editor and pasted imports accept every textbook B chapter including Text A/B/C',()=>{
  assert.ok(book.entries.every(e=>validChapter.test(e.chapter)))
  assert.ok(!validChapter.test('U1TD'))
  const {entries}=previewImport([], 'confusion 混淆 U1TA\nturn out\t生产 u10tc\nroot 根 U1R1')
  assert.deepEqual(entries.map(e=>[e.chapter,e.senses[0].zh]),[['U1TA','混淆'],['U10TC','生产'],['U1R1','根']])
})
