import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readBackup, writeBackup } from '../src/backup.ts'
import { makeInitialData } from '../src/demo.ts'
import { addCollegeBook } from '../src/pack.ts'
import { emptyScope, groupEntries, rateCard, startCards } from '../src/model.ts'
import { Swipe } from '../src/swipe.ts'

const pack = readBackup(readFileSync(new URL('../src/college.json', import.meta.url), 'utf8'))
const book = pack.books[0]
test('catalog contains the full enriched edition with no scans or history', () => {
  assert.equal(pack.session, null)
  assert.equal(pack.events.length, 0)
  assert.equal(pack.books.length, 1)
  assert.equal(book.entries.length, 1011)
  assert.equal(new Set(book.entries.map(e => e.chapter)).size, 32)
  assert.equal(groupEntries(book.entries).length, 998)
  assert.ok(book.entries.every(e => !e.source))
  const senses = book.entries.flatMap(e => e.senses)
  assert.equal(senses.length, 1138)
  assert.equal(senses.filter(s => s.origin === 'supplement').length, 124)
  assert.ok(senses.every(s => s.mnemonic && s.soundHint && s.ipa && s.zh && s.examples[0].en && s.examples[0].zh))
  assert.equal(startCards(book, emptyScope(book.id), 'example', true).items.length, 1138)
})
test('adding is idempotent, preserves sessions and settings and isolates personal edits', () => {
  const saved = structuredClone(makeInitialData())
  saved.settings.touchpad = 'reverse'
  saved.session = startCards(saved.books[0], emptyScope(saved.books[0].id), 'word', false)
  const old = rateCard(saved, saved.session.id, 0, 'known')
  const next = addCollegeBook(old, book)
  assert.equal(next.books.length, 2)
  assert.equal(next.events, old.events)
  assert.equal(next.session, old.session)
  assert.equal(next.settings.touchpad, 'reverse')
  next.books[1].entries[0].word = 'changed'
  assert.notEqual(book.entries[0].word, 'changed')
  assert.equal(addCollegeBook(next, book), next)
  assert.deepEqual(readBackup(writeBackup(next)), next)
  assert.throws(() => readBackup(writeBackup(next).replace('"reverse"', '"broken"')))
})

const wheel = (deltaX: number, deltaY=0) => ({ deltaX, deltaY, deltaMode: 0, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false })
test('trackpad builds up small deltas and locks until inertia ends even across card mounts', () => {
  const pad = new Swipe()
  assert.ok(pad.push(wheel(35), 0, 'natural').offset < 0)
  assert.equal(pad.push(wheel(30), 14, 'natural').action, undefined)
  assert.equal(pad.push(wheel(35), 31, 'natural').action, 'left')
  pad.cancel()
  for (let t=45;t<650;t+=15) assert.equal(pad.push(wheel(89), t, 'natural').action, undefined)
  assert.equal(pad.push(wheel(-110), 900, 'natural').action, 'right')
  assert.equal(pad.push(wheel(-110), 1200, 'reverse').action, 'left')
  assert.equal(pad.push({...wheel(6), deltaMode:1}, 1500, 'natural').action, 'left')
})
test('a continuous right swipe cannot rate the next card after the 520 ms deal animation', () => {
  const pad = new Swipe()
  assert.equal(pad.push(wheel(-110), 0, 'natural').action, 'right')
  for (let t = 20; t <= 520; t += 20) {
    assert.deepEqual(pad.push(wheel(-48), t, 'natural', true), { capture:true, offset:0 })
  }
  pad.cancel() // The outgoing card unmounts.
  for (let t = 540; t <= 1440; t += 20) {
    assert.deepEqual(pad.push(wheel(-32), t, 'natural'), { capture:true, offset:0 })
  }
  assert.equal(pad.push(wheel(-100), 1690, 'natural').action, 'right')
})
test('a swipe begun while picking or animating stays suppressed until a real pause', () => {
  const pad = new Swipe()
  assert.ok(pad.push(wheel(-50), 0, 'natural').offset)
  assert.deepEqual(pad.push(wheel(-55), 35, 'natural', true), { capture:true, offset:0 })
  assert.deepEqual(pad.push(wheel(0,90), 50, 'natural', true), { capture:false, offset:0 })
  assert.equal(pad.push(wheel(-140), 380, 'natural', true).action, undefined)
  assert.equal(pad.push(wheel(-140), 530, 'natural').action, undefined)
  assert.equal(pad.push(wheel(-140), 780, 'natural').action, 'right')
})
test('scrolling, zoom, modifiers, small gestures and disabled input do not rate', () => {
  const pad = new Swipe()
  for (const entry of [wheel(0,190),wheel(102,130), {...wheel(120), ctrlKey:true}, {...wheel(-120),shiftKey:true}]) {
    assert.deepEqual(pad.push(entry, 0, 'natural'), {capture:false,offset:0})
  }
  assert.equal(pad.push(wheel(-112), 30, 'natural').action, undefined)
  assert.equal(pad.push(wheel(78), 400, 'natural').action, undefined)
  assert.equal(pad.push(wheel(64), 610, 'natural').action, undefined)
  assert.deepEqual(pad.push(wheel(-145), 1100, 'off'), {capture:false,offset:0})
})
