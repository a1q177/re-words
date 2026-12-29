import test from 'node:test'
import assert from 'node:assert/strict'
import { readBackup, writeBackup } from '../src/backup.ts'
import { demoBook as book, makeInitialData } from '../src/demo.ts'
import { dailyPlan, planFor } from '../src/learning.ts'
import { transferPayload } from '../src/merge.ts'
import {
  activateSession, continueAfterMiss, emptyScope, rateCard, shuffleRemaining,
  startCards, startReading, startReview, studyOrder, targetKey, undoRating,
} from '../src/model.ts'
import type { Data, StudyItem } from '../src/model.ts'

const scope = emptyScope(book.id)
const free = startCards(book, scope, 'word', true)
const now = new Date(2027, 2, 10, 12)
const keys = (items: StudyItem[]) => items.map(item => targetKey(item.target)).sort()
const restore = (data: Data) => readBackup(writeBackup(data))

test('free practice shuffles only filtered items and preserves whole entries and individual example cards', t => {
  t.mock.method(Math, 'random', () => .999)
  const section = { ...scope, unit:'U1' }
  for (const ordered of [startReading(book, section), startCards(book, section, 'example', true)]) {
    assert.strictEqual(studyOrder(ordered, false), ordered)
    const shuffled = studyOrder(ordered, true)
    assert.equal(shuffled.shuffled, true)
    assert.equal(shuffled.items[0], ordered.items.at(-1))
    assert.deepEqual(keys(shuffled.items), keys(ordered.items))
    const active = activateSession(makeInitialData(), shuffled)
    assert.deepEqual(restore(active).session, shuffled)
    assert.deepEqual(readBackup(transferPayload(active)).session, shuffled)
  }
})

test('daily shuffle samples all unseen words before limiting, then resumes and extends the saved order', t => {
  t.mock.method(Math, 'random', () => .999)
  const data = makeInitialData()
  assert.equal(planFor(data).shuffle, false)
  data.settings.plan = { bookId:book.id, adaptive:false, limit:4, shuffle:true }
  const practice = startCards(book, scope, 'example', true)
  const graded = rateCard(activateSession(data, practice), practice.id, 0, 'known', now)
  const daily = dailyPlan(graded, book, now).newCards()
  assert.equal(daily.shuffled, true)
  assert.equal(daily.items.length, 3)
  assert.equal(daily.items[0].target.id, free.items.at(-1)!.target.id)
  assert.ok(!daily.items.some(item => item.target.id === free.items[0].target.id))
  const active = restore(activateSession(graded, daily))
  assert.equal(planFor(active).shuffle, true)
  assert.strictEqual(dailyPlan(active, book, now).resume, active.session)
  active.settings.plan!.limit = 10
  const extended = dailyPlan(active, book, now).resume!
  assert.deepEqual(extended.items.slice(0, 3), daily.items)
  assert.equal(new Set(keys(extended.items)).size, 9)
  assert.ok(!extended.items.some(item => item.target.id === free.items[0].target.id))
})

test('reshuffling preserves progress and undo can still remove the exact inserted repeat', t => {
  t.mock.method(Math, 'random', () => .15)
  const review = startReview(free.items, '复习')
  const initial = activateSession(makeInitialData(), review)
  const first = rateCard(initial, review.id, 0, 'known', now)
  const missed = rateCard(first, review.id, 1, 'again', now, true)
  assert.strictEqual(shuffleRemaining(missed), missed)
  const active = restore(continueAfterMiss(missed, review.id, 1))
  const shuffled = shuffleRemaining(active)
  const next = shuffled.session!
  assert.strictEqual(shuffled.events, active.events)
  assert.equal(next.position, 2)
  assert.deepEqual(next.items.slice(0, 2), free.items.slice(0, 2))
  assert.notEqual(next.items[2], active.session!.items[2])
  assert.notEqual(next.undo!.insertedAt, active.session!.undo!.insertedAt)
  assert.deepEqual(keys(next.items), keys(active.session!.items))
  assert.equal(next.pickSeq, 1)
  const again = shuffleRemaining(shuffled)
  assert.equal(again.session?.pickSeq, 2)
  const undone = undoRating(restore(again))
  assert.equal(undone.session?.position, 1)
  assert.deepEqual(undone.events, first.events)
  assert.deepEqual(keys(undone.session!.items), keys(free.items))
})

test('reader reshuffling keeps earlier pages and skips queues with fewer than two remaining words', () => {
  const reading = { ...startReading(book, scope), position:5 }
  const data = activateSession(makeInitialData(), reading)
  const shuffled = shuffleRemaining(data).session!
  assert.deepEqual(shuffled.items.slice(0, 5), reading.items.slice(0, 5))
  assert.notEqual(shuffled.items[5], reading.items[5])
  assert.deepEqual(keys(shuffled.items), keys(reading.items))
  const last = { ...data, session:{ ...shuffled, position:shuffled.items.length - 1 } }
  assert.strictEqual(shuffleRemaining(last), last)
})

test('backup validation accepts older settings and rejects malformed shuffle flags', () => {
  const data = activateSession(makeInitialData(), free)
  assert.deepEqual(restore(data), data)
  const raw = JSON.parse(writeBackup(data))
  raw.data.session.shuffled = 'yes'
  assert.throws(() => readBackup(JSON.stringify(raw)), /不完整/)
  delete raw.data.session.shuffled
  raw.data.settings.plan = { ...planFor(data), shuffle:1 }
  assert.throws(() => readBackup(JSON.stringify(raw)), /不完整/)
})
