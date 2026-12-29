import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkpoint, chunkPrefix, readCheckpoint } from '../src/checkpoint.ts'
import type { DayCache, Guard, Snapshot } from '../src/checkpoint.ts'
import { makeInitialData } from '../src/demo.ts'
import { emptyScope, rateCard, startCards, undoRating, type Data } from '../src/model.ts'

function sample(size: number): Data {
  const original = makeInitialData()
  const book = original.books[0]
  const session = startCards(book, emptyScope(book.id), 'word', false)
  const event = rateCard({ ...original, session }, session.id, 0, 'known').events[0]
  return { ...original, session, events: Array.from({ length: size }, (_, i) => ({ ...event, id: 'old-' + i })) }
}

// Emulate the structured clones and key ordering used by the IDB meta store.
function library() {
  const records = new Map()
  const writes: string[] = []
  let committed: DayCache | undefined
  const rows = (): Snapshot[] => records.get('backups')?.rows ?? []
  const store = {
    put(row: {key: string}) { records.set(row.key, structuredClone(row)); writes.push(row.key) },
    delete(key: string) { records.delete(key) },
  }
  function save(data: Data, previous?: Data, guard?: Guard, day = 1) {
    writes.length = 0
    committed = checkpoint(store, rows(), data, previous, guard, committed, new Date(2026, 0, day, 12))
    return committed?.id
  }
  function read(id: string) {
    const chunks = [...records.keys()].filter(key => key.startsWith(chunkPrefix(id))).sort().map(key => records.get(key))
    return readCheckpoint(records.get(id), records.get(id + '-books')?.value, chunks)
  }
  return { records, rows, writes, save, read }
}

test('daily snapshots write one tail block on rating, then remove it on undo', () => {
  const db = library()
  const initial = sample(3072)
  const id = db.save(initial)!
  assert.deepEqual(db.read(id), initial)
  const next = rateCard(initial, initial.session!.id, 0, 'again', new Date(), true)
  db.save(next, initial)
  assert.deepEqual(db.read(id), next)
  const blocks = db.writes.filter(key => key.startsWith(chunkPrefix(id)))
  assert.equal(blocks.length, 1)
  assert.equal(db.records.get(blocks[0]).value.length, 1)
  assert.ok(!db.writes.includes(id + '-books'))
  const undone = undoRating(db.read(id))
  db.save(undone, next)
  assert.deepEqual(db.read(id), undone)
  assert.ok(!db.records.has(blocks[0]))
  const edited = { ...undone, settings: { ...undone.settings, mask: true } }
  db.save(edited, undone)
  assert.deepEqual(db.writes, [id, 'backups'])
  assert.deepEqual(db.read(id), edited)
})

test('rewrites changed history and shrinks snapshots without reviving old reviews', () => {
  const db = library()
  const initial = sample(800)
  const id = db.save(initial)!
  const middle = { ...initial, events: initial.events.filter((_, i) => i !== 150) }
  db.save(middle, initial)
  assert.deepEqual(db.read(id), middle)
  const clipped = { ...middle, events: middle.events.slice(0, 380) }
  db.save(clipped, middle, '恢复前')
  assert.deepEqual(db.read(id), clipped)
  assert.deepEqual(db.read(db.rows()[1].id), middle)
  db.records.delete([...db.records.keys()].find(key => key.startsWith(chunkPrefix(id))))
  assert.throws(() => db.read(id), /不完整/)
})

test('keeps seven independent days and four pre-operation checkpoints, pruning every part', () => {
  const db = library()
  let previous = sample(515)
  const firstId = db.save(previous)!
  for (let day = 2; day <= 8; day++) {
    const next = { ...previous, events: previous.events.slice(0, -1) }
    const id = db.save(next, previous, '合并前', day)!
    assert.deepEqual(db.read(id), next)
    assert.deepEqual(db.read(db.rows()[1].id), previous)
    previous = next
  }
  assert.equal(db.rows().length, 11)
  assert.ok(![...db.records.keys()].some(key => key.startsWith(firstId)))
  assert.equal([...db.records.keys()].filter(key => key.startsWith('guard-')).length, 4)
  for (const row of db.rows()) assert.equal(db.read(row.id).events.length, row.reviews)
})

test('reads both older snapshot layouts and rebuilds the first daily snapshot from older data', () => {
  const data = sample(300)
  const id = 'day-2026-01-01'
  const { books, ...rest } = data
  assert.deepEqual(readCheckpoint({ key: id, data }, undefined, []), data)
  assert.deepEqual(readCheckpoint({ key: id, split: true, data: rest }, books, []), data)
  const db = library()
  db.records.set('backups', { key: 'backups', rows: [{ id, split: true, reason: '每日备份', reviews: 300 }] })
  db.records.set(id, { key: id, data: rest, split: true })
  db.records.set(id + '-books', { value: books })
  db.save(data, data)
  assert.deepEqual(db.read(id), data)
  assert.equal(db.rows()[0].chunks, 2)
  assert.ok(!('events' in db.records.get(id).data))
})
