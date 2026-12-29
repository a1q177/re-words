import test from 'node:test'
import assert from 'node:assert/strict'
import { PICK_MAX_SPEED, PICK_SPEED_DEAD_ZONE, PICK_UP_THRESHOLD, pickerKnobOffset, pickerSpeed, pickerTarget, pickerWindow, positiveMod, rotateToFront } from '../src/picker.ts'
import { emptyScope, pickQueuedCard, rateCard, startCards, undoRating } from '../src/model.ts'
import { demoBook, makeInitialData } from '../src/demo.ts'
import { readBackup, writeBackup } from '../src/backup.ts'

test('knob distance controls signed scroll speed, not absolute card position', () => {
  assert.equal(positiveMod(-1, 8), 7)

  assert.equal(pickerKnobOffset(40, 120), 40)
  assert.equal(pickerKnobOffset(-40, 120), -40)
  assert.ok(pickerKnobOffset(400, 120) > 120 && pickerKnobOffset(400, 120) < 120 * 1.17)
  assert.equal(pickerKnobOffset(-80, 120), -80)
  assert.equal(pickerKnobOffset(20, 0), 0)

  assert.equal(pickerSpeed(0, 120), 0)
  assert.equal(pickerSpeed(PICK_SPEED_DEAD_ZONE, 120), 0)
  assert.equal(pickerSpeed(-PICK_SPEED_DEAD_ZONE, 120), 0)
  assert.equal(pickerSpeed(120, 120), PICK_MAX_SPEED)
  assert.equal(pickerSpeed(-120, 120), -PICK_MAX_SPEED)
  assert.equal(pickerSpeed(400, 120), PICK_MAX_SPEED, 'rubber-band overshoot never exceeds full speed')
  assert.ok(pickerSpeed(10, 120) > 0 && pickerSpeed(10, 120) < pickerSpeed(30, 120))
  assert.ok(pickerSpeed(30, 120) < pickerSpeed(60, 120) && pickerSpeed(60, 120) < pickerSpeed(120, 120))
  assert.equal(pickerSpeed(-60, 120), -pickerSpeed(60, 120))
  assert.equal(pickerSpeed(50, 0), 0)
  assert.equal(pickerSpeed(120, 120, -PICK_UP_THRESHOLD), 0, 'hold the selection still until release')
  assert.equal(pickerSpeed(-100, 120, -PICK_UP_THRESHOLD - 20), 0)
  assert.equal(pickerSpeed(-100, 120, -PICK_UP_THRESHOLD + 1), pickerSpeed(-100, 120))
})

test('selection moves with a clamped cursor inside the real queue, never wraps', () => {
  for (let i = 0; i < 8; i++) {
    const reached = new Set(Array.from({ length: 801 }, (_, n) => pickerTarget(8, n / 100)))
    assert.equal(reached.size, 8, 'the cursor can reach every queued card')
  }
  assert.equal(pickerTarget(8, -1), 0)
  assert.equal(pickerTarget(8, 0), 0)
  assert.equal(pickerTarget(8, 4.4), 4)
  assert.equal(pickerTarget(8, 4.6), 5)
  assert.equal(pickerTarget(8, 999), 7)
  assert.equal(pickerTarget(1, 999), 0)
  assert.equal(pickerTarget(0, 3), 0)
})

test('picker window is linear: at either end only the inward side is shown', () => {
  const rest = pickerWindow(8, 0)
  assert.deepEqual(rest.map(({ index }) => index), [0, 1, 2, 3, 4])
  assert.deepEqual(rest.map(({ rel }) => rel), [0, 1, 2, 3, 4])
  const end = pickerWindow(8, 7)
  assert.deepEqual(end.map(({ index }) => index), [3, 4, 5, 6, 7])
  assert.deepEqual(end.map(({ rel }) => rel), [-4, -3, -2, -1, 0])
  assert.ok(!end.some(({ index }) => index === 0), 'the first card does not wrap to the right of the last card')
  const half = pickerWindow(8, .5)
  assert.equal(half.find(({ index }) => index === 0)?.rel, -.5)
  assert.equal(half.find(({ index }) => index === 1)?.rel, .5)
  assert.equal(new Set(half.map(({ index }) => index)).size, half.length)
  assert.ok(half.every(({ rel }) => Math.abs(rel) <= 4))
  const middle = pickerWindow(22, 10)
  assert.deepEqual(middle.map(({ index }) => index), [6, 7, 8, 9, 10, 11, 12, 13, 14])
  assert.ok(middle.every(({ index, rel }) => rel === index - 10))
  assert.deepEqual(pickerWindow(1, 0), [{ index: 0, rel: 0 }])
  assert.deepEqual(pickerWindow(0, 0), [])
  assert.deepEqual(pickerWindow(8, Number.NaN), [])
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
