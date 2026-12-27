import test from 'node:test'
import assert from 'node:assert/strict'
import { pronunciationSources } from '../src/pronunciation.ts'

test('textbook notation is expanded before pronunciation', () => {
  for (const [headword, spoken] of [
    ['have issues with sb/sth', 'have issues with somebody or something'],
    ["be in sb's shadow", "be in somebody's shadow"],
    ['drive sb. crazy', 'drive somebody crazy'],
    ['turn…into', 'turn into'],
    ['take ... for granted', 'take for granted'],
    ['express train/bus', 'express train or bus'],
    ['UPS', 'U P S'],
    ['Francis I', 'Francis the First'],
    ['come up (to)', 'come up to'],
    ['answer the/a phone', 'answer the phone'],
  ]) assert.equal(new URL(pronunciationSources(headword)[0].url).searchParams.get('text'), spoken)
})

test('online pronunciation sources encode words, phrases and sentences', () => {
  const word = pronunciationSources('acrylamide')
  assert.equal(word.length, 2)
  assert.equal(word[0].referrerPolicy, 'no-referrer')
  assert.match(word[0].url, /^https:\/\/fanyi\.baidu\.com\/gettts\?lan=en&text=acrylamide&spd=3&source=web$/)
  assert.match(word[1].url, /^https:\/\/dict\.youdao\.com\/dictvoice\?audio=acrylamide&type=2$/)
  const phrase = pronunciationSources('account for')
  assert.equal(phrase.length, 1, 'the dictionary endpoint is not a sentence/TTS fallback')
  assert.equal(phrase[0].referrerPolicy, 'no-referrer')
  assert.match(phrase[0].url, /^https:\/\/fanyi\.baidu\.com\/gettts\?/)
  assert.ok(phrase[0].url.includes('account%20for'))
  const sentence = pronunciationSources('  The report mentions acrylamide.  ')
  assert.equal(sentence.length, 1, 'full sentences use the Baidu voice only; Youdao returns HTTP 500 for them')
  assert.equal(sentence[0].referrerPolicy, 'no-referrer')
  assert.ok(sentence.every(source => !source.url.includes(' ')))
  assert.ok(sentence[0].url.includes('The%20report%20mentions%20acrylamide.'))
  assert.deepEqual(pronunciationSources('   '), [])
  assert.deepEqual(pronunciationSources('x'.repeat(221)), [])
})
