import assert from 'node:assert/strict'
import test from 'node:test'
import { createCardLookup, ratingForDirection, summarizeCard } from '../src/cardDeck.ts'
import { demoBook } from '../src/demo.ts'
import { makeBook, previewImport } from '../src/importer.ts'
import { emptyScope, latestReviews, rateCard, startCards, startReview, targetKey } from '../src/model.ts'
import type { Data } from '../src/model.ts'

test('mixed deck previews and pronunciation resolve the book of each word and sense', () => {
  const other = makeBook('第二本', previewImport([], 'begin 开始 U1').entries)
  const demo = startCards(demoBook, emptyScope(demoBook.id), 'example', false)
  const added = startCards(other, emptyScope(other.id), 'word', false)
  const deck = startReview([...added.items, ...demo.items.slice(1, 4)], '到期复习')
  const lookup = createCardLookup([demoBook, other])
  assert.deepEqual(deck.items.map(item => lookup(item).word), ['begin', 'approach', 'assess', 'context'])
  assert.equal(lookup(deck.items[1]).sense?.zh, '方法；途径')
  assert.strictEqual(lookup(deck.items[0]), lookup(deck.items[0]))
  assert.equal(createCardLookup([demoBook])(deck.items[0]).word, '')
  const edited = structuredClone(other)
  edited.entries[0].word = 'start'
  assert.equal(createCardLookup([edited])(deck.items[0]).word, 'start')
})

test('current target and per-round counts agree with the full history even on repeated cards', () => {
  const session = startCards(demoBook, emptyScope(demoBook.id), 'word', false)
  const first = session.items[0].target
  let data: Data = { session, books: [demoBook], events: [], settings: { mask: false, mnemonics: true } }
  const start = Date.UTC(2026, 0, 1)
  for (let i = 0; i < 6; i++) {
    data = rateCard(data, session.id, i, i === 0 ? 'again' : 'hard', new Date(start + i * 1000))
  }
  const alternate = { ...data.events[0], sessionId: 'another-round', occurredAt: new Date(start + 10000).toISOString() }
  const events = [
    { ...alternate, id: 'other-book', target: { ...first, bookId: 'another' } },
    { ...alternate, id: 'sense', target: { ...first, kind: 'sense' as const } },
    ...data.events.slice().reverse(),
  ]
  const summary = summarizeCard(events, session.id, first)
  assert.strictEqual(summary.previous, latestReviews(events).get(targetKey(first)))
  assert.deepEqual(summary.roundReviews, latestReviews(data.events))
  assert.deepEqual(summary.totals, { known: 0, again: 0, hard: 5 })
})

test('a rightward gesture or key counts as hard after revealing the answer', () => {
  assert.equal(ratingForDirection(false, false), 'known')
  assert.equal(ratingForDirection(false, true), 'hard')
  assert.equal(ratingForDirection(true, false), 'again')
  assert.equal(ratingForDirection(true, true), 'again')
})
