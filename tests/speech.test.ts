import test from 'node:test'
import assert from 'node:assert/strict'
import { pronunciationSources } from '../src/pronunciation.ts'

test('online pronunciation sources encode words, phrases and sentences', () => {
  const word = pronunciationSources('acrylamide')
  assert.equal(word.length, 2)
  assert.equal(word[0].referrerPolicy, 'no-referrer')
  assert.match(word[0].url, /^https:\/\/fanyi\.baidu\.com\/gettts\?lan=en&text=acrylamide&spd=3&source=web$/)
  assert.match(word[1].url, /^https:\/\/dict\.youdao\.com\/dictvoice\?audio=acrylamide&type=2$/)
  const phrase = pronunciationSources('account for')
  assert.equal(phrase[0].referrerPolicy, 'no-referrer')
  assert.match(phrase[0].url, /^https:\/\/fanyi\.baidu\.com\/gettts\?/)
  assert.ok(phrase[0].url.includes('account%20for'))
  const sentence = pronunciationSources('  The report mentions acrylamide.  ')
  assert.equal(sentence[0].referrerPolicy, 'no-referrer')
  assert.ok(sentence.every(source => !source.url.includes(' ')))
  assert.ok(sentence[0].url.includes('The%20report%20mentions%20acrylamide.'))
  assert.deepEqual(pronunciationSources('   '), [])
  assert.deepEqual(pronunciationSources('x'.repeat(221)), [])
})
