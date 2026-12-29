import assert from 'node:assert/strict'
import { test } from 'node:test'
import { previewImport, appendImport, makeBook, readFileText, newImportEntries } from '../src/importer.ts'
import { readBackup, readImport, writeBackup } from '../src/backup.ts'
import { mergeData, transferPayload } from '../src/merge.ts'
import { emptyScope, filterEntries, getReviewQueue, groupEntries, rateCard, startCards, undoRating } from '../src/model.ts'
import type { Data } from '../src/model.ts'
import { demoBook, makeInitialData } from '../src/demo.ts'
import { applyPack } from '../src/pack.ts'

test('a local edition adds sound hints without overwriting notes, history or deleted books', () => {
  const original = structuredClone(makeInitialData())
  original.settings.packRevision = 1
  const old = structuredClone(original)
  old.books[0].entries[0].senses[0].mnemonic = '我写的笔记'
  old.session = startCards(old.books[0], emptyScope(old.books[0].id), 'word', false)
  const saved = rateCard(old, old.session.id, 0, 'hard')
  const update = structuredClone(original)
  update.settings.packRevision = 2
  update.books[0].entries[0].senses[0].soundHint = '示例近音'
  update.books[0].entries[0].senses[0].mnemonic = '新版笔记'
  const next = applyPack(saved, update, original)
  assert.equal(next.books[0].entries[0].senses[0].mnemonic, '我写的笔记')
  assert.equal(next.books[0].entries[0].senses[0].soundHint, '示例近音')
  assert.equal(next.events, saved.events)
  assert.equal(next.session, saved.session)
  assert.equal(applyPack(next, update), next)
  assert.deepEqual(readBackup(writeBackup(next)), next)
  assert.deepEqual(applyPack({ ...original, books: [] }, update).books, [])
})

test('retains chapter membership and neighboring meanings instead of merging duplicate words', () => {
  const preview = previewImport([
    { name: 'page2.txt', text: 'maintain /meɪnˈteɪn/ v. repair a machine 保养 U4L2' },
    { name: 'page1.txt', text: 'maintain/meɪnˈteɪn/v.keep something going 维持 U6R1\n\nmaintain/meɪnˈteɪn/v.keep something going 维持 U6R1' },
  ])
  assert.equal(preview.rows, 3)
  assert.equal(preview.duplicates, 1)
  assert.equal(groupEntries(preview.entries).length, 1)
  assert.equal(preview.entries[1].source?.name, 'page2.txt')
  const book = makeBook('Test', preview.entries)
  assert.equal(filterEntries(book, { ...emptyScope(book.id), unit: 'U6', letter: 'M' })[0].senses[0].zh, '维持')
  assert.equal(appendImport(book, preview.entries).added, 0)
})

test('re-importing synced TXT skips equivalent entries without hiding distinct meanings', () => {
  const text = 'adapt /əˈdæpt/ v. 适应 U1R1\nmaintain /meɪnˈteɪn/ v. 保持 U1R1'
  const book = makeBook('高频词', previewImport([], text).entries)
  const local = { ...makeInitialData(), books: [book] }
  const remote = mergeData({ ...local, books: [] }, readImport(transferPayload(local)).data).data.books[0]
  assert.ok(remote.entries.every(entry => !entry.source))
  assert.equal(appendImport(remote, previewImport([], text).entries).added, 0)
  const extra = ['adapt /əˈdæpt/ v. 适应 U2R1', 'adapt /əˈdæpt/ v. 改编 U1R1',
    'adapt /əˈdæpt/ vt. 适应 U1R1', 'adapt /ˈædæpt/ v. 适应 U1R1']
  const input = previewImport([], [text, ...extra].join('\n')).entries
  assert.deepEqual(newImportEntries(remote, input), input.slice(2))
  assert.equal(appendImport(remote, input).added, 4)
  book.entries[0].senses[0].zh = '手动校正后的释义'
  assert.equal(appendImport(book, input).added, 4)
})

test('compact backups and legacy indented JSON keep the same envelope and learning scope', () => {
  const data = makeInitialData()
  const scope = { ...emptyScope(demoBook.id), cetMode: 'weak' as const, cetWords: ['maintain'] }
  data.session = startCards(demoBook, scope, 'word', false)
  data.settings = { ...data.settings, plan: { bookId: demoBook.id, limit: 20, adaptive: true, examDate: '2027-03-04' } }
  const compact = writeBackup(data)
  const parsed = JSON.parse(compact)
  const indented = JSON.stringify(parsed, null, 2)
  assert.ok(compact.length < indented.length)
  assert.deepEqual(readImport(compact), { data, sync: false })
  assert.deepEqual(readImport('\uFEFF' + indented), { data, sync: false })
  parsed.data.settings.plan.examDate = '2027-02-29'
  assert.throws(() => readBackup(JSON.stringify(parsed)), /不完整/)
  delete parsed.data.settings.plan.examDate
  delete parsed.data.session.scope.cetWords
  assert.throws(() => readBackup(JSON.stringify(parsed)), /不完整/)
})

test('recognizes multiple pronunciations and keeps ambiguous phrase rows visible for review', async () => {
  const raw = 'survey /səˈveɪ/v. investigate 调查：/ˈsɜːveɪ/n. a study 调查报告 U5R1\n' +
    'Windsor/ˈwɪndzə/knot 温莎结 U1R1\n' +
    'account for be a reason for 说明缘由 U8R2'
  const [survey, phrase, idiom] = previewImport([{ name: 'sample.txt', text: raw }]).entries
  assert.deepEqual(survey.senses.map(({ pos, ipa, zh }) => [pos, ipa, zh]), [
    ['v', 'səˈveɪ', '调查'], ['n', 'ˈsɜːveɪ', '调查报告'],
  ])
  assert.equal(phrase.word, 'Windsor knot')
  assert.ok(phrase.flags.length)
  assert.equal(idiom.word, 'account for')
  assert.ok(idiom.source?.raw.includes('说明缘由'))
  assert.equal(await readFileText(new Blob([new Uint8Array([255, 254, 97, 0])])), 'a')
})

test('context cards keep one meaning and unlearned cards return once without double grading', () => {
  const scope = { ...emptyScope(demoBook.id), unit: 'U1R1', search: 'maintain' }
  const session = startCards(demoBook, scope, 'example', true)
  assert.equal(session.items.length, 2)
  assert.ok(session.items.every(({ target }) => target.kind === 'sense'))
  const state = { ...makeInitialData(), session }
  const now = new Date('2026-01-02T12:00:00.000Z')
  const missed = rateCard(state, session.id, 0, 'again', now)
  assert.equal(missed.session?.items.length, 3)
  assert.strictEqual(rateCard(missed, session.id, 0, 'known', now), missed)
  assert.equal(getReviewQueue(missed, 'again').length, 1)
  assert.equal(getReviewQueue(missed, 'due', now).length, 0)
  assert.equal(getReviewQueue(missed, 'due', new Date(now.getTime() + 10 * 60000)).length, 1)
  const undone = undoRating(missed)
  assert.deepEqual(undone.session?.items, session.items)
  assert.equal(undone.events.length, 0)
})

test('books without example sentences offer regular word cards', () => {
  const book = makeBook('无例句', previewImport([], 'glimpse\tn. 一瞥 U1R1').entries)
  const [item] = startCards(book, emptyScope(book.id), 'example', false).items
  assert.equal(item.target.kind, 'word')
})

test('book mode can add a chosen meaning from another chapter without enrolling the rest', () => {
  const extra = demoBook.entries.find(({ word, chapter }) => word === 'maintain' && chapter === 'U2R1')!.senses[0].id
  const scope = { ...emptyScope(demoBook.id), unit: 'U1R1', search: 'maintain' }
  const session = startCards(demoBook, scope, 'example', false, [extra, extra])
  assert.equal(session.items.length, 2)
  assert.equal(session.items[1].senseId, extra)
})

test('backup round trips progress and rejects invalid JSON or dangling session entries', () => {
  const session = startCards(demoBook, emptyScope(demoBook.id), 'word', false)
  const data = rateCard({ ...makeInitialData(), session }, session.id, 0, 'known')
  assert.deepEqual(readBackup(writeBackup(data)), data)
  assert.throws(() => readBackup('['), /JSON/)
  const parsed = JSON.parse(writeBackup(data)) as { data: Data }
  parsed.data.session!.items[0].entryIds = ['bad']
  assert.throws(() => readBackup(JSON.stringify(parsed)), /不完整/)
  const badStability = JSON.parse(writeBackup(data)) as { data: Data }
  badStability.data.events[0].stability = -1
  assert.throws(() => readBackup(JSON.stringify(badStability)), /不完整/)
  const missingState = JSON.parse(writeBackup(data)) as { data: Data }
  delete missingState.data.events[0].stability
  assert.throws(() => readBackup(JSON.stringify(missingState)), /不完整/)
})
