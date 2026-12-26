import test from 'node:test'
import assert from 'node:assert/strict'
import { DRAG_DEAD_ZONE, resistedDrag, swipeCommit } from '../src/gesture.ts'

test('small uncertain dragging barely moves the card and needs a deliberate release', () => {
  assert.equal(resistedDrag(DRAG_DEAD_ZONE, 108), 0)
  assert.ok(resistedDrag(30, 108) > 0 && resistedDrag(30, 108) < 10)
  assert.ok(resistedDrag(80, 108) < 80)
  assert.ok(resistedDrag(80, 108) > resistedDrag(30, 108))
  assert.ok(Math.abs(resistedDrag(400, 108)) < 108)
  assert.equal(resistedDrag(-90, 108), -resistedDrag(90, 108))
  assert.equal(swipeCommit(45, 4, 390, 900), false)
  assert.equal(swipeCommit(60, 8, 390, 500), false)
  assert.equal(swipeCommit(90, 8, 390, 1000), true)
  assert.equal(swipeCommit(70, 67, 390, 120), false)
  assert.equal(swipeCommit(80, 60, 390, 100), true)
  assert.equal(swipeCommit(110, 4, 347, 800), true)
  assert.equal(swipeCommit(90, 2, 390, 90), true)
  assert.equal(swipeCommit(110, 100, 347, 120), false)
  assert.equal(swipeCommit(-110, 3, 347, 800), true)
})
