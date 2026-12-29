import { groupEntries, wordKey } from './model.ts'
import type { Book, Entry } from './model.ts'

export type ChoiceMode = 'enZh' | 'zhEn' | 'confusable' | 'rapid'
export const rapidSeconds = 8
export function isChoice(mode?: string): mode is ChoiceMode {
  return mode==='enZh' || mode==='zhEn' || mode==='confusable' || mode==='rapid'
}

// Only interchangeable spellings. Similar meanings and neighbouring words are
// not spelling variants (auto/automobile, advice/advise, etc.).
const variants = new Map<string, string>()
for (const pair of [
  'aeroplane airplane','analyse analyze','behaviour behavior','cancelled canceled',
  'centre center','colour color','defence defense','favourite favorite','flavour flavor',
  'honour honor','labour labor','neighbour neighbor','organisation organization',
  'organise organize','recognise recognize','realise realize','theatre theater',
  'travelled traveled','travelling traveling','grey gray','catalogue catalog',
  'dialogue dialog','apologise apologize','judgement judgment',
]) {
  const [a,b] = pair.split(' ')
  variants.set(a,b)
  variants.set(b,a)
}
export function sameSpelling(a: string, b: string) {
  return a===b || variants.get(a)===b
}

export function taskSenses(entries: Entry[], senseId?: string) {
  return entries.flatMap(e=>e.senses).filter(s=>!senseId || s.id===senseId)
}
export function taskMeaning(entries: Entry[], senseId?: string) {
  return taskSenses(entries,senseId).map(s=>s.zh || s.en).filter(Boolean).join(' / ')
}

// A cloze is offered only for a complete, literal occurrence of the word or
// phrase. Mask every occurrence, including mixed case and curly apostrophes.
export function clozePrompt(entries: Entry[], senseId?: string) {
  const word = wordKey(entries[0]?.word ?? '')
  if (!word) return
  for (const sense of taskSenses(entries,senseId)) for (const example of sense.examples) {
    const text = example.en.normalize('NFKC').replace(/[’‘]/g,"'").trim().replace(/\s+/g,' ')
    const lower = text.toLowerCase()
    let start = 0, prompt = ''
    for (let at=lower.indexOf(word); at>=0; at=lower.indexOf(word,at+word.length)) {
      const end = at+word.length
      if (/[a-z0-9'\-]/.test(lower[at-1] ?? '') || /[a-z0-9'\-]/.test(lower[end] ?? '')) continue
      prompt += text.slice(start,at)+'____'
      start = end
    }
    prompt+=text.slice(start)
    if (start && /[a-z]/i.test(prompt)) return { prompt, example, meaning:sense.zh || sense.en }
  }
}

type Option = { key:string; word:string; meaning:string; senses:string[] }
function makeOption(entries: Entry[], senseId?: string): Option {
  const word = entries[0].word
  const meaning = taskSenses(entries,senseId).map(s=>s.zh.trim()).filter(Boolean).join(' / ')
  return { key:wordKey(word), word, meaning, senses:meaning.split(/[、，,；;／/]/).map(s=>s.trim()).filter(Boolean) }
}

type Bank = { choices:Option[]; byMeaning:Map<string,Set<string>>; similar?:Map<string,Option[]> }
const banks = new WeakMap<Entry[],Bank>()
function bankFor(book:Book): Bank {
  const cached = banks.get(book.entries)
  if (cached) return cached
  const byMeaning = new Map<string,Set<string>>()
  const choices:Option[] = []
  for (const {entries,key} of groupEntries(book.entries)) {
    const option = makeOption(entries)
    if (option.meaning) choices.push(option)
    const meanings = [taskMeaning(entries), ...taskSenses(entries).map(s=>s.zh || s.en)]
    for (const meaning of meanings) {
      if (!meaning) continue
      const keys = byMeaning.get(meaning) ?? new Set<string>()
      keys.add(key)
      byMeaning.set(meaning,keys)
    }
  }
  const result = { choices, byMeaning }
  banks.set(book.entries,result)
  return result
}

// Only reveal a cue for an ambiguous prompt. Use enough letters to distinguish
// equal-length answers without disclosing the entire target.
export function spellingCue(books:Book[], word:string, meaning:string) {
  const key = wordKey(word)
  const matches = books.flatMap(book=>[...bankFor(book).byMeaning.get(meaning) ?? []]).filter(w=>w!==key)
  if (!matches.length && !variants.has(key)) return ''
  if (variants.has(key) && matches.every(w=>sameSpelling(w,key))) return '英美拼写均可'
  const letters = key.replace(/[^a-z]/g,'')
  if (!letters) return ''
  const similar = matches.map(w=>w.replace(/[^a-z]/g,'')).filter(w=>w.length===letters.length)
  let size = 1
  while (size<letters.length-1 && similar.some(w=>w.startsWith(letters.slice(0,size)))) size++
  return [letters.length>1 && letters.slice(0,size)+'…', letters.length+' 个字母', variants.has(key) && '英美拼写均可'].filter(Boolean).join(' · ')
}

// Deleting one letter catches near neighbours without comparing every pair
// in a 5,000-word book. Include common pairs differing by several letters.
const pairs = [
  'accept except','affect effect','advice advise','adapt adopt','assure ensure insure',
  'complement compliment','desert dessert','economic economical','emigrate immigrate',
  'expand expend','farther further','imply infer','later latter','lose loose',
  'maintain retain sustain','personal personnel','principal principle','quiet quite',
  'raise rise','sensitive sensible','stationary stationery','weather whether',
].map(pair=>pair.split(' '))
function signatures(key:string) {
  if (!/^[a-z]{3,28}$/.test(key)) return []
  return [key,...Array.from(key,(_,i)=>key.slice(0,i)+key.slice(i+1))]
}
function neighbours(bank:Bank, key:string) {
  if (!bank.similar) {
    const index = new Map<string,Option[]>()
    for (const option of bank.choices) for (const signature of signatures(option.key)) {
      const group = index.get(signature)
      if (group) group.push(option)
      else index.set(signature,[option])
    }
    bank.similar = index
  }
  const paired = pairs.find(pair=>pair.includes(key))
  const related = paired ? bank.choices.filter(o=>paired.includes(o.key)) : []
  return [...new Set([...related,...signatures(key).flatMap(s=>bank.similar!.get(s) ?? [])])]
}

function different(a:Option, b:Option) {
  return !sameSpelling(a.key,b.key) && a.meaning!==b.meaning && !a.senses.some(s=>b.senses.includes(s))
}

// Rebuild the same choices when an unfinished session resumes, without storing
// example text or a duplicate copy of the word bank in the backup.
export function choiceQuestion(book:Book, entries:Entry[], senseId:string|undefined, mode:ChoiceMode, seed:string) {
  const answer = makeOption(entries,senseId)
  if (!answer.meaning) return
  const bank = bankFor(book)
  const options = [answer]
  const related = mode==='confusable'
  const candidates = related ? neighbours(bank,answer.key) : bank.choices
  let value = 0
  for (const char of seed+answer.key) value = (Math.imul(value,31)+char.charCodeAt(0))>>>0
  const offset = related ? 0 : value % candidates.length
  // Alphabetical books would otherwise put three consecutive words (with
  // the same initial) next to an easily identifiable correct answer.
  const stride = related ? 1 : Math.max(1,Math.floor(candidates.length/3))
  for (let i=0;i<candidates.length && options.length<(related?3:4);i++) {
    const index = (i % 3)*stride + Math.floor(i/3)
    const candidate = candidates[(offset+(related || i>=3*stride ? i : index))%candidates.length]
    if (options.every(other=>different(other,candidate))) options.push(candidate)
  }
  if (options.length<2) return
  for (let i=options.length-1;i>0;i--) {
    value = (Math.imul(value,1664525)+1013904223)>>>0
    const j = Math.floor(value/4294967296*(i+1))
    const swap = options[i]
    options[i] = options[j]
    options[j] = swap
  }
  return { answer, options }
}
