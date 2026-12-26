import test from 'node:test'
import assert from 'node:assert/strict'
import { PICK_UP_THRESHOLD, pickerDelta, pickerKnobOffset, pickerMaxSteps, pickerTarget, pickerWindow, positiveMod, rotateToFront } from '../src/picker.ts'
import { emptyScope, pickQueuedCard, rateCard, startCards, undoRating } from '../src/model.ts'
import { demoBook, makeInitialData } from '../src/demo.ts'
import { readBackup, writeBackup } from '../src/backup.ts'

test('picker is circular, symmetric and reaches every queued card', () => {
  assert.equal(pickerMaxSteps(1), 0)
  assert.equal(pickerMaxSteps(2), 1)
  assert.equal(pickerMaxSteps(7), 3)
  assert.equal(pickerMaxSteps(8), 4)
  assert.equal(pickerMaxSteps(71), 35)
  assert.equal(positiveMod(-1, 8), 7)

  assert.equal(pickerKnobOffset(40, 120), 40)
  assert.equal(pickerKnobOffset(-40, 120), -40)
  assert.ok(pickerKnobOffset(400, 120) > 120 && pickerKnobOffset(400, 120) < 120 * 1.17)
  assert.equal(pickerKnobOffset(-80, 120), -80)
  assert.equal(pickerKnobOffset(20, 0), 0)

  assert.equal(pickerDelta(0, 120, 4), 0)
  assert.equal(pickerDelta(120, 120, 4), 4)
  assert.equal(pickerDelta(-60, 120, 4), -2)
  assert.equal(pickerDelta(-999, 120, 4), -4)
  assert.equal(pickerDelta(999, 120, 4), 4)
  for (let i = 0; i < 8; i++) {
    const reached = new Set(Array.from({ length: 401 }, (_, n) => pickerTarget(8, (n - 200) / 50)))
    assert.equal(reached.size, 8, 'a full sweep can preview every card in an eight-card queue')
  }
  assert.equal(pickerTarget(8, -1), 7)
  assert.equal(pickerTarget(8, 4.4), 4)
  assert.equal(pickerTarget(8, 4.6), 5)
  assert.equal(pickerTarget(1, 999), 0)
})

test('picker window has unique nearby cards with continuous circular offsets', () => {
  const rest = pickerWindow(8, 0)
  assert.deepEqual(rest.map(({ index }) => index), [0, 1, 2, 3, 4, 5, 6, 7])
  assert.deepEqual(rest.map(({ rel }) => rel), [0, 1, 2, 3, 4, -3, -2, -1])
  const half = pickerWindow(8, .5)
  assert.equal(half.find(({ index }) => index === 0)?.rel, -.5)
  assert.equal(half.find(({ index }) => index === 1)?.rel, .5)
  assert.equal(new Set(half.map(({ index }) => index)).size, half.length)
  assert.ok(half.every(({ rel }) => Math.abs(rel) <= 4.5))
  const left = pickerWindow(8, -1)
  assert.equal(left.find(({ index }) => index === 7)?.rel, 0)
  assert.deepEqual(pickerWindow(1, 0), [{ index: 0, rel: 0 }])
  assert.deepEqual(pickerWindow(0, 0), [])
})

test('rotating slides only the remaining queue in order', () => {
  assert.deepEqual(rotateToFront(['a', 'b', 'c', 'd'], 0), ['a', 'b', 'c', 'd'])
  assert.deepEqual(rotateToFront(['a', 'b', 'c', 'd'], 2), ['c', 'd', 'a', 'b'])
  assert.deepEqual(rotateToFront(['a', 'b', 'c', 'd'], -1), ['d', 'a', 'b', 'c'])
  assert.deepEqual(rotateToFront([], 3), [])
})

test('choosing a later card keeps history, makes it current and returns the skipped cards in order', () => {
  const session = startCards(demoBook, emptyScope(demoBook.id), 'word', false)
  assert.ok(session.items.length >= 6)
  const original = session.items
  const state = { ...makeInitialData(), session }
  assert.equal(pickQueuedCard(state, session.id, 0, 0), state)
  assert.equal(pickQueuedCard(state, session.id, 0, original.length), state)
  const now = new Date('2026-01-03T12:00:00.000Z')
  const picked = pickQueuedCard(state, session.id, 0, 2)
  assert.deepEqual(picked.session?.items, [...original.slice(2), ...original.slice(0, 2)])
  assert.equal(picked.session?.items.length, original.length)
  assert.equal(picked.session?.position, 0)
  assert.equal(picked.session?.pickSeq, 1)
  assert.equal(picked.session?.undo, undefined)
  assert.equal(picked.events.length, state.events.length)
  assert.equal(picked.events.length, 0)
  assert.deepEqual(readBackup(writeBackup(picked)), picked)

  // Rating the selected card goes through the normal scheduler; no phantom review is created for skipped cards.
  const rated = rateCard(picked, session.id, 0, 'known', now)
  assert.equal(rated.events.length, 1)
  assert.deepEqual(rated.events[0].target, original[2].target)
  assert.equal(rated.session?.position, 1)
  assert.deepEqual(rated.session?.items[1].target, original[3].target)
  // Undo returns to the state after choosing: the chosen card is current again, the rotation remains.
  const undone = undoRating(rated)
  assert.deepEqual(undone.session?.items, picked.session?.items)
  assert.equal(undone.session?.position, 0)
  assert.equal(undone.events.length, 0)
  // The real "again" scheduler still inserts its repeat copy after the chosen current card.
  const missedAgain = rateCard(picked, session.id, 0, 'again', now, true)
  assert.equal(missedAgain.session?.viewingMiss, true)
  assert.equal(missedAgain.session?.position, 0)
  assert.equal(missedAgain.session?.items.length, original.length + 1)
  assert.deepEqual(missedAgain.session?.items[5].target, original[2].target)
  assert.deepEqual(missedAgain.session?.items[1].target, original[3].target)
  assert.deepEqual(undoRating(missedAgain).session?.items, picked.session?.items)
})

test('picker clears the old undo slot and cannot rotate a missed card before it is settled', () => {
  const session = startCards(demoBook, emptyScope(demoBook.id), 'word', false)
  const now = new Date('2026-01-03T12:00:00.000Z')
  const first = rateCard({ ...makeInitialData(), session }, session.id, 0, 'known', now)
  assert.equal(first.session?.position, 1)
  assert.ok(first.session?.undo)
  const picked = pickQueuedCard(first, session.id, 1, 4)
  assert.equal(picked.session?.undo, undefined)
  assert.equal(picked.session?.position, 1)
  assert.deepEqual(picked.session?.items[1].target, session.items[4].target)
  assert.equal(picked.events.length, 1)
  const missed = rateCard({ ...makeInitialData(), session }, session.id, 0, 'again', now, true)
  assert.equal(missed.session?.viewingMiss, true)
  assert.equal(pickQueuedCard(missed, session.id, 0, 2), missed)
  assert.equal(pickQueuedCard({ ...picked, session: { ...picked.session!, id: 'other' } }, session.id, 1, 2).session?.id, 'other')
})

test('upward confirmation threshold is deliberately separate from horizontal movement', () => {
  assert.equal(PICK_UP_THRESHOLD, 56)
})
