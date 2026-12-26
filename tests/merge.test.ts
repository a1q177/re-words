import test from 'node:test'
import assert from 'node:assert/strict'
import { demoBook, makeInitialData } from '../src/demo.ts'
import { emptyScope, rateCard, startCards, undoRating, getReviewQueue } from '../src/model.ts'
import type { Data, Rating } from '../src/model.ts'
import { nextReview } from '../src/memory.ts'
import { mergeData, transferPayload } from '../src/merge.ts'
import { checkDigits, decodeTicket, encodeTicket } from '../src/pairing.ts'
import { readBackup, writeBackup } from '../src/backup.ts'

const now = Date.parse('2026-12-01T10:00:00Z')
const rated = (rating: Rating, at = now) => {
  const data = structuredClone(makeInitialData())
  data.session = startCards(data.books[0], emptyScope(demoBook.id), 'word', false)
  return rateCard(data, data.session.id, 0, rating, new Date(at), true)
}

test('independent answers for the same card both count and produce the same review deadline in either order', () => {
  const a = rated('again')
  const b = rated('known', now + 600000)
  const ab = mergeData(a, b)
  const ba = mergeData(b, a)
  assert.deepEqual(ab.data.events, ba.data.events)
  assert.equal(ab.added, 1)
  assert.equal(ab.data.events.length, 2)
  const expected = nextReview(a.events[0], 'known', now + 600000)
  assert.equal(ab.data.events[1].dueAt, expected.dueAt)
  assert.equal(ab.data.events[1].difficulty, expected.difficulty)
  assert.equal(ab.data.events[1].stability, expected.stability)
  assert.equal(ab.data.events[1].ruleVersion, 3)
  assert.equal(ab.data.session?.id, b.session?.id)
  assert.equal(getReviewQueue(ab.data, 'all')[0].event.id, b.events[0].id)
  assert.deepEqual(mergeData(ab.data, a).data.events, ab.data.events)
  assert.equal(mergeData(b, ab.data).added, 1)
  assert.equal(mergeData(ab.data, ba.data).added, 0)
})

test('replaying a v3 history rebuilds stability, difficulty and deadlines after merging', () => {
  const base = rated('hard'), first = base.events[0]
  const at1 = Date.parse(first.dueAt)
  const second = nextReview(first, 'known', at1)
  const e2 = { ...first, id: 'second', rating: 'known' as const, occurredAt: new Date(at1).toISOString(),
    dueAt: second.dueAt, difficulty: second.difficulty, streak: second.streak, stability: second.stability }
  const at2 = Date.parse(second.dueAt)
  const third = nextReview(e2, 'again', at2)
  const e3 = { ...e2, id: 'third', rating: 'again' as const, occurredAt: new Date(at2).toISOString(),
    dueAt: third.dueAt, difficulty: third.difficulty, streak: third.streak, stability: third.stability }
  const full = { ...base, events: [first, e2, e3] }
  const partial = { ...base, events: [first, e3] }
  const merged = mergeData(full, partial).data
  assert.deepEqual(merged.events, [first, e2, e3])
  assert.deepEqual(mergeData(partial, full).data.events, [first, e2, e3])
  assert.deepEqual(readBackup(writeBackup(merged)).events, [first, e2, e3])
  assert.equal(merged.events[2].stability, third.stability)
})

test('same millisecond answers survive, older rule deadlines and per-device settings stay intact', () => {
  const a = rated('known'), b = rated('hard')
  a.events[0].ruleVersion = 1
  a.settings.touchpad = 'reverse'
  b.settings.touchpad = 'off'
  const left = mergeData(a, b).data, right = mergeData(b, a).data
  assert.equal(left.settings.touchpad, 'reverse')
  assert.equal(right.settings.touchpad, 'off')
  assert.equal(left.events.length, 2)
  assert.deepEqual(left.events, right.events)
  assert.equal(left.events.find(e => e.id === a.events[0].id)?.dueAt, a.events[0].dueAt)
})

test('undo survives subsequent sync with a stale device and a JSON round trip', () => {
  const a = rated('again')
  const b = undoRating(a)
  const merged = mergeData(a, b)
  assert.equal(merged.withdrawn, 1)
  assert.equal(merged.data.events.length, 0)
  assert.equal(merged.data.session?.viewingMiss, false)
  assert.equal(merged.data.session?.items.length, b.session?.items.length)
  assert.deepEqual(mergeData(a, readBackup(writeBackup(merged.data))).data.events, [])
  assert.equal(mergeData(b, a).data.events.length, 0)
  assert.throws(() => readBackup(writeBackup({ ...a, revoked: [a.events[0].id] })))
  assert.throws(() => readBackup(writeBackup({ ...b, sessionUpdatedAt: 'yesterday' })))
})

test('preserve local corrections, add missing content and skip raw source lines during network transfer', () => {
  const source = rated('hard')
  const local = structuredClone(source)
  const first = source.books[0].entries[0]
  first.source = { name: 'private.txt', line: 1, raw: 'private data' }
  first.senses[0].zh = '其他解释'
  first.senses.push({ ...first.senses[0], id: 'new-sense' })
  const wire = transferPayload(source)
  assert(!wire.includes('private'))
  assert(writeBackup(source).includes('private'))
  const remote = readBackup(wire)
  const result = mergeData(local, remote)
  assert.equal(result.conflicts, 1)
  assert.equal(result.data.books[0].entries[0].senses.length, first.senses.length)
  assert.notEqual(result.data.books[0].entries[0].senses[0].zh, '其他解释')
  const blank: Data = { ...makeInitialData(), books: [] }
  const install = mergeData(blank, remote)
  assert.equal(install.newBooks, 1)
  assert.equal(install.data.events.length, 1)
  assert.equal(install.data.session?.id, remote.session?.id)
})

test('refuse ambiguous identities rather than removing one of the two answers', () => {
  const a = rated('known')
  const b = structuredClone(a)
  b.events[0].rating = 'hard'
  assert.throws(() => mergeData(a, b), /同一条/)
  const c = structuredClone(a)
  c.books[0].entries[0].word = 'other'
  assert.throws(() => mergeData(a, c), /英文拼写/)
})

const sdp = ['v=0','m=application 9 UDP/DTLS/SCTP webrtc-datachannel',
  'a=fingerprint:sha-256 00:BB', 'a=candidate:1 1 udp 20 192.168.0.9 55555 typ host generation 0',
  'a=ext:~A~B~V~~', 'a=sctp-port:5000', ''].join('\r\n')

test('pairing codes preserve descriptions, bind answers to offers and validate expiry', async () => {
  const a = await encodeTicket({ type:'offer', sdp })
  const b = await encodeTicket({ type:'answer', sdp }, a.ticket)
  assert.equal((await decodeTicket(a.code)).sdp, sdp)
  assert.deepEqual(await decodeTicket(b.code, a.ticket), b.ticket)
  assert.match(await checkDigits(a.code, b.code), /^[0-9]{6}$/)
  await assert.rejects(decodeTicket(a.code, a.ticket))
  await assert.rejects(decodeTicket(b.code))
  await assert.rejects(decodeTicket(b.code, { ...a.ticket, room: 'invalid' }))
  const old = await encodeTicket({ type:'answer', sdp }, { ...a.ticket, at: Date.now() - 360000 })
  await assert.rejects(decodeTicket(old.code, a.ticket), /过期/)
  const media = await encodeTicket({ type:'offer', sdp: sdp + 'm=audio 9 RTP/AVP 0\r\n' })
  await assert.rejects(decodeTicket(media.code))
  await assert.rejects(decodeTicket('CIYE1.invalid'))
  await assert.rejects(decodeTicket('https://example.org/'))
})
test('two devices that resume the same deck at equal times choose the same bookmark', () => {
  const a = rated('known')
  const b = structuredClone(a)
  a.sessionUpdatedAt = b.sessionUpdatedAt = new Date(now).toISOString()
  b.session!.position = 2
  delete b.session!.undo
  assert.deepEqual(mergeData(a, b).data.session, mergeData(b, a).data.session)
})
