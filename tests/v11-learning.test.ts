import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { demoBook as book, makeInitialData } from '../src/demo.ts'
import { readBackup, writeBackup } from '../src/backup.ts'
import { transferPayload, mergeData } from '../src/merge.ts'
import { bookProgress, calendar, dailyPlan, dayKey, difficultSession, levelOf, planFor, shiftDay } from '../src/learning.ts'
import { DAY, MINUTE, nextReview } from '../src/memory.ts'
import { activateSession, emptyScope, groupEntries, rateCard, removeBook, sessionKind, startCards,
  startReading, startReview, undoRating, unfinishedSessions } from '../src/model.ts'
import type { Data, Rating, ReviewEvent, StudyItem } from '../src/model.ts'
import { cet4Id, cet6Id, cetBook, installBook } from '../src/pack.ts'

// Use local dates deliberately. A UTC ISO prefix and a calendar day need not match.
const now = new Date(2027, 0, 1, 12)
const yesterday = shiftDay(now, -1)
const scope = emptyScope(book.id)
const free = () => startCards(book, scope, 'word', true)
const words = free().items
const senses = startCards(book, scope, 'example', true).items
const maintain = senses.filter(i => i.entryIds.some(id => book.entries.some(e => e.word === 'maintain' && e.id === id)))
const other = cetBook(cet4Id, [['abandon', '放弃', 'əˈbændən', 'vt.'], ['ability', '能力', 'əˈbɪləti', 'n.']])
const [a, b] = startCards(other, emptyScope(other.id), 'word', false).items

function answer(item: StudyItem, date: Date, rating: Rating = 'known'): ReviewEvent {
  const { dueAt, difficulty, streak, stability } = nextReview(undefined, rating, date.getTime())
  return { id: crypto.randomUUID(), sessionId: 'past', target: item.target, rating,
    occurredAt: date.toISOString(), ruleVersion: 3, dueAt, difficulty, streak, stability }
}

function planned(events: ReviewEvent[] = [], limit = 10, adaptive = true): Data {
  const data = makeInitialData()
  data.settings.plan = { bookId: book.id, limit, adaptive }
  return { ...data, books: [book, other], events }
}

test('daily quota groups senses across chapters, skips previously rated words and counts undo', () => {
  const events = [
    answer(maintain[2], now), answer(maintain[0], yesterday),
    answer(words[0], now), answer(senses[0], now), answer(a, now),
  ]
  const data = planned(events)
  const task = dailyPlan(data, book, now)
  assert.equal(task.totalWords, 22)
  assert.equal(task.fresh, 1)
  assert.equal(task.unseen, 20)
  assert.equal(task.remaining, 9)
  assert.equal(task.daysLeft, 2)
  const daily = task.newCards()
  assert.equal(daily.items.length, 9)
  assert.equal(daily.items[0].target.id, 'approach')
  assert.ok(daily.items.every(i => !['maintain', 'adapt'].includes(i.target.id)))
  const rated = rateCard(activateSession(data, daily), daily.id, 0, 'known', now)
  assert.equal(dailyPlan(rated, book, now).fresh, 2)
  assert.deepEqual(dailyPlan(undoRating(rated), book, now).newCards().items, daily.items)
})

test('review pressure across books halves the goal at twice the limit, even as due cards are completed', () => {
  const past = shiftDay(now, -5)
  const events = [...words.slice(0, 18), a, b].map(item => answer(item, past))
  const plan = (history: ReviewEvent[], adaptive = true) =>
    dailyPlan(planned(history, 10, adaptive), book, now)
  assert.equal(plan(events.slice(1)).adjusted, 10)
  assert.equal(plan(events).adjusted, 5)
  assert.equal(plan(events, false).adjusted, 10)
  const progress = plan([answer(a, now), ...events])
  assert.equal(progress.reviewed, 1)
  assert.equal(progress.due, 19)
  assert.equal(progress.reviewGoal, 20)
  assert.equal(progress.adjusted, 5)
  assert.equal(progress.goal, 4, 'only four unseen words are left')
  assert.equal(progress.percent, 4)
  assert.equal(progress.review().items.length, 19)
})

test('finishing the book caps progress and batches due cards without collapsing their separate targets', () => {
  const past = [...words, ...senses].map(i => answer(i, shiftDay(now, -4)))
  const review = dailyPlan(planned(past), book, now)
  assert.equal(review.unseen, 0)
  assert.equal(review.goal, 0)
  assert.equal(review.newCards().items.length, 0)
  assert.equal(review.due, words.length + senses.length)
  assert.equal(review.review().items.length, 30)
  const done = dailyPlan(planned(words.map(i => answer(i, yesterday))), book, now)
  assert.equal(done.daysLeft, 0)
  assert.equal(done.percent, 100)
  assert.equal(done.due, 0)
})

test('due cutoff is inclusive, early practice is excluded and daily counts reset at local midnight', () => {
  const midnight = new Date(2027, 0, 1)
  const before = new Date(midnight.getTime() - 1)
  const event = answer(words[0], new Date(midnight.getTime() - 10 * MINUTE), 'again')
  const data = planned([event])
  assert.equal(dailyPlan(data, book, before).fresh, 1)
  assert.equal(dailyPlan(data, book, before).due, 0)
  const task = dailyPlan(data, book, midnight)
  assert.equal(task.fresh, 0)
  assert.equal(task.due, 1)
  const reviewed = dailyPlan(planned([answer(words[0], midnight), event]), book, midnight)
  assert.equal(reviewed.reviewed, 1)
  assert.equal(reviewed.due, 0)
  assert.equal(dailyPlan(planned([answer(words[1], yesterday), answer(words[1], now)]), book, now).reviewed, 0)
})

test('calendar groups attempts by local day, allows today off and stops at a gap', () => {
  const events = [-4, -2, -1, -1].map(i => answer(words[0], shiftDay(now, i)))
  assert.equal(dayKey(yesterday), '2026-12-31')
  assert.equal(calendar(events, now).days.get('2026-12-31'), 2)
  assert.equal(calendar(events, now).streak, 2)
  assert.equal(calendar(events, shiftDay(now, 1)).streak, 0)
  assert.equal(calendar([...events, answer(words[0], now)], now).streak, 3)
  assert.equal(dayKey(shiftDay(new Date(2028, 2, 1), -1)), '2028-02-29')
})

test('mastery needs both recall and a sufficiently long, repeated history', () => {
  const known = answer(words[0], now)
  const mature = { ...known, streak: 2, stability: 14 * DAY }
  assert.equal(levelOf(undefined, now), 0)
  assert.equal(levelOf(answer(words[0], now, 'again'), now), 1)
  assert.equal(levelOf(answer(words[0], now, 'hard'), now), 2)
  assert.equal(levelOf(known, now), 3)
  assert.equal(levelOf({ ...mature, streak: 1 }, now), 3)
  assert.equal(levelOf({ ...mature, stability: 14 * DAY - 1 }, now), 3)
  assert.equal(levelOf(mature, now), 4)
  assert.equal(levelOf(mature, shiftDay(now, 16)), 3)
  assert.equal(levelOf(mature, shiftDay(now, 100)), 2)
  assert.equal(levelOf(mature, shiftDay(now, 500)), 1)
})

test('difficult practice ranks repeated misses, uses the latest missed sense and drops mastered words', () => {
  const misses = [words[0], words[1], maintain[0], words[0], maintain[1], words[0]]
    .map((item, i) => answer(item, shiftDay(now, i - 6), 'again')).reverse()
  const report = bookProgress(book, misses, now)
  assert.deepEqual(report.counts, [19, 3, 0, 0, 0])
  assert.deepEqual(report.difficult.map(w => [w.key, w.misses]), [['adapt', 3], ['maintain', 2]])
  assert.equal(report.chapters.get('U1R1')?.weak, 3)
  assert.equal(report.chapters.get('U2R1')?.weak, 0, 'both missed senses belong to U1R1')
  assert.deepEqual(difficultSession(book, report.difficult).items, [words[0], maintain[1]])
  const mastered = { ...answer(words[0], now), streak: 2, stability: 14 * DAY }
  assert.deepEqual(bookProgress(book, [mastered, ...misses], now).difficult.map(w => w.key), ['maintain'])
})

function fiveTasks(): Data {
  const data = planned([answer(words[0], shiftDay(now, -2), 'again'), answer(words[0], yesterday, 'again')])
  const daily = dailyPlan(data, book, now).newCards()
  const rated = rateCard(activateSession(data, daily), daily.id, 0, 'known', now)
  const tasks = [free(), startReading(other, emptyScope(other.id)), dailyPlan(rated, book, now).review(),
    difficultSession(book, bookProgress(book, rated.events, now).difficult)]
  return tasks.reduce(activateSession, rated)
}

test('five independent tasks survive backup and sync, including undo, while plans stay local', () => {
  const data = fiveTasks()
  const sessions = unfinishedSessions(data)
  assert.deepEqual(sessions.map(sessionKind), ['difficult', 'review', 'book', 'cards', 'daily'])
  const daily = sessions[4]
  assert.equal(daily.position, 1)
  assert.ok(daily.undo)
  assert.deepEqual(readBackup(writeBackup(data)), data)
  const incoming = readBackup(transferPayload(data))
  assert.equal(incoming.settings.plan, undefined)
  const merged = mergeData(planned([], 30), incoming).data
  assert.equal(planFor(merged).limit, 30)
  assert.deepEqual(unfinishedSessions(merged), sessions)
  const resumed = activateSession(merged, daily)
  const replaced = activateSession(resumed, free())
  assert.equal(unfinishedSessions(replaced).length, 5)
  assert.ok(!unfinishedSessions(replaced).some(s => s.id === sessions[3].id))
  assert.equal(replaced.paused?.id, daily.id)
  const remoteUndo = undoRating(resumed)
  const reconciled = mergeData({ ...data, sessionUpdatedAt: now.toISOString() }, remoteUndo).data
  const rewound = unfinishedSessions(reconciled).find(s => s.id === daily.id)!
  assert.equal(rewound.position, 0)
  assert.equal(rewound.undo, undefined)
  assert.ok(!reconciled.events.some(e => e.id === daily.undo!.eventId))
})

test('invalid plan limits and duplicate or orphaned task slots fail backup validation', () => {
  const data = fiveTasks()
  const broken = (edit: (v: Data) => void) => {
    const copy = structuredClone(data)
    edit(copy)
    assert.throws(() => readBackup(writeBackup(copy)), /不完整/)
  }
  for (const limit of [0, 1.5, 101]) broken(d => { d.settings.plan!.limit = limit })
  broken(d => { d.savedSessions![0].id = d.session!.id })
  broken(d => { d.savedSessions![0] = free() })
  broken(d => { d.savedSessions![1].items[0].entryIds = ['missing'] })
  broken(d => { delete d.paused })
  broken(d => { d.session = null })
})

test('deleting the active book promotes another task and keeps backups and transfers readable', () => {
  const data = removeBook(fiveTasks(), book.id, now)
  assert.equal(planFor(data).bookId, other.id)
  assert.equal(data.session?.scope?.bookId, other.id)
  assert.equal(data.paused, undefined)
  assert.equal(data.savedSessions, undefined)
  assert.equal(data.events.length, 0)
  assert.deepEqual(readBackup(writeBackup(data)), data)
  assert.deepEqual(readBackup(transferPayload(data)).session, data.session)
})

test('deleting another book rebases the pending miss and undo in a mixed queue', () => {
  const queue = startReview([a, words[0], words[1], b, words[2]], '到期复习')
  let data = activateSession(planned(), queue)
  data = rateCard(data, queue.id, 0, 'known', yesterday)
  data = rateCard(data, queue.id, 1, 'known', yesterday)
  data = rateCard(data, queue.id, 2, 'again', now, true)
  const reduced = readBackup(writeBackup(removeBook(data, other.id, now)))
  assert.equal(reduced.session?.position, 1)
  assert.equal(reduced.session?.viewingMiss, true)
  assert.equal(reduced.session?.undo?.insertedAt, 3)
  assert.deepEqual(reduced.session?.items, [words[0], words[1], words[2], words[1]])
  const undone = undoRating(reduced)
  assert.deepEqual(undone.session?.items, words.slice(0, 3))
  assert.deepEqual(undone.events.map(e => e.target), [words[0].target])
  assert.equal(readBackup(transferPayload(undone)).session?.position, 1)
  const removedMiss = readBackup(writeBackup(removeBook(data, book.id, now)))
  assert.deepEqual(removedMiss.session?.items, [a, b])
  assert.equal(removedMiss.session?.position, 1)
  assert.ok(!removedMiss.session?.viewingMiss && !removedMiss.session?.undo)
})

const json = (name: string) => readFileSync(new URL('../src/' + name + '.json', import.meta.url), 'utf8')

test('CET lists install once, keep stable shared-word identities per book and support ordinary study', () => {
  let data = makeInitialData()
  for (const [id, name, count] of [[cet4Id, 'cet4', 3848], [cet6Id, 'cet6', 5407]] as const) {
    const rows = JSON.parse(json(name))
    const template = cetBook(id, rows)
    assert.equal(groupEntries(template.entries).length, count)
    assert.equal(template.entries.length, count)
    assert.ok(template.entries.every((e, i) => e.chapter === 'U' + (Math.floor(i / 50) + 1)
      && e.senses[0].ipa && e.senses[0].pos && /\p{Script=Han}/u.test(e.senses[0].zh)))
    assert.equal(startCards(template, emptyScope(id), 'example', true).items.length, count)
    data = installBook(data, template)
    assert.strictEqual(installBook(data, cetBook(id, rows)), data)
    assert.equal(template.entries[0].id, cetBook(id, rows.slice(0, 1)).entries[0].id)
  }
  const [four, six] = data.books.slice(1)
  assert.equal(four.entries[0].word, six.entries[0].word)
  assert.notEqual(four.entries[0].id, six.entries[0].id)
  assert.equal(readBackup(transferPayload(data)).books.length, 3)
  assert.throws(() => cetBook(cet4Id, []), /不完整/)
  assert.throws(() => cetBook(cet6Id, [['word', '', '', '']]), /不完整/)
})

test('changing quota retains a pending miss and reindexes its undo slot', () => {
  const data = planned([],20)
  const daily = dailyPlan(data,book,now).newCards()
  const missed = rateCard(activateSession(data,daily),daily.id,0,'again',now,true)
  const reduced = { ...missed, settings: { ...missed.settings, plan:{ bookId:book.id, limit:3, adaptive:false } } }
  const next = dailyPlan(reduced,book,now).resume!
  assert.equal(next.items.length,4)
  assert.equal(next.undo?.insertedAt,3)
  assert.equal(next.viewingMiss,true)
  const restored = readBackup(writeBackup(activateSession(reduced,next)))
  const undone = undoRating(restored)
  assert.equal(undone.events.length,0)
  assert.deepEqual(undone.session?.items,daily.items.slice(0,3))
})

test('daily resumption skips words graded elsewhere and expands after a change of quota', () => {
  const data = planned()
  const daily = dailyPlan(data,book,now).newCards()
  const active = activateSession(data,daily)
  const practice = free()
  const graded = rateCard(activateSession(active,practice),practice.id,0,'hard',now)
  const task = dailyPlan(graded,book,now)
  assert.equal(task.fresh,1)
  assert.deepEqual(task.resume?.items,daily.items.slice(1))
  const more = { ...graded, settings:{...graded.settings,plan:{bookId:book.id,limit:20,adaptive:false}} }
  const resumed = dailyPlan(more,book,now).resume!
  assert.equal(resumed.items.length,19)
  assert.deepEqual(resumed.items,words.slice(1,20))
  assert.equal(dailyPlan(more,book,shiftDay(now,1)).resume?.items.length,20)
  assert.deepEqual(readBackup(writeBackup(activateSession(more,resumed))).paused,graded.session)
})
