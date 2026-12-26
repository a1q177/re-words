import test from 'node:test'
import assert from 'node:assert/strict'
import { activateSession, emptyScope, rateCard, startCards, startReading } from '../src/model.ts'
import type { Data } from '../src/model.ts'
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
