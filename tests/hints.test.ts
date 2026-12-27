import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { readBackup, writeBackup } from '../src/backup.ts'
import { activateSession, emptyScope, rateCard, startCards } from '../src/model.ts'
import { upgradeHints } from '../src/pack.ts'

const catalog = readBackup(readFileSync(new URL('../src/college.json', import.meta.url), 'utf8'))
const book = catalog.books[0]
const old: Record<string, string> = JSON.parse(readFileSync(new URL('../src/oldHints.json', import.meta.url), 'utf8'))

test('each original pronunciation cue maps to a distinct short association for its sense', () => {
  const senses = book.entries.flatMap(e => e.senses)
  assert.equal(Object.keys(old).length, 1138)
  assert.equal(senses.length, Object.keys(old).length)
  for (const sense of senses) {
    assert.ok(old[sense.id])
    assert.notEqual(old[sense.id], sense.soundHint)
    assert.match(sense.soundHint!, /^「[^「」]+」[^。]+。$/u)
  }
  assert.equal(new Set(senses.map(s => s.soundHint)).size, senses.length)
  const minutes = book.entries.find(e => e.word === 'minute')!.senses
  assert.notEqual(minutes[0].soundHint!.split('」')[0], minutes[1].soundHint!.split('」')[0])
})

test('upgrading hints changes only untouched originals, preserving progress, edits, and intentionally removed hints', () => {
  const saved = structuredClone(catalog)
  saved.settings.packRevision = 2
  const entries = saved.books[0].entries
  for (const entry of entries) for (const sense of entry.senses) sense.soundHint = old[sense.id]
  entries[0].senses[0].soundHint = '我自己写的近音'
  entries[1].senses[0].soundHint = ''
  entries[2].word = 'another expression'
  entries[3].senses[0].mnemonic = '保留这个自定义助记'
  const cards = startCards(saved.books[0], emptyScope(book.id), 'word', true)
  const data = rateCard(activateSession(saved, cards), cards.id, 0, 'known')
  const before = structuredClone(data)
  const updated = upgradeHints(data, book, old)
  assert.deepEqual(data, before)
  assert.equal(updated.settings.packRevision, 3)
  const current = updated.books[0].entries
  assert.deepEqual(current.slice(0, 3), entries.slice(0, 3))
  assert.equal(current[3].senses[0].mnemonic, '保留这个自定义助记')
  assert.equal(current[3].senses[0].soundHint, book.entries[3].senses[0].soundHint)
  assert.deepEqual(current.slice(4), book.entries.slice(4))
  assert.deepEqual(updated.session, data.session)
  assert.deepEqual(updated.events, data.events)
  assert.deepEqual(readBackup(writeBackup(updated)), updated)
})
