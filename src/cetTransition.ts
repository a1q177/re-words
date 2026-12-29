import { levelOf } from './learning.ts'
import { compareReviews, entryIndex, type Book, type CetMode, type ReviewEvent } from './model.ts'
import { cet4Id, cet6Id } from './pack.ts'

export const cetLabels:Record<CetMode,string> = {
  extra:'六级新增词', unmastered:'跳过四级已掌握词', weak:'重合词中的薄弱词',
}

// Use the same latest word/sense rule as the mastery chart. Both books
// retain independent grading targets, including when spellings coincide.
export function cetGroups(six:Book, four:Book | undefined, fourWords:ReadonlySet<string>,
  events:ReviewEvent[], now:Date) {
  const latest = new Map<string,Map<string,ReviewEvent>>([[cet4Id,new Map()],[cet6Id,new Map()]])
  for (const event of events) {
    const {bookId,kind,id} = event.target
    const book = bookId===cet4Id ? four : bookId===cet6Id ? six : undefined
    if (!book) continue
    const key = kind==='word' ? id : entryIndex(book).senses.get(id)?.word
    if (!key) continue
    const words = latest.get(bookId)!
    const prior = words.get(key)
    if (!prior || compareReviews(prior,event)<=0) words.set(key,event)
  }
  const result: Record<CetMode,string[]> = {extra:[],unmastered:[],weak:[]}
  const weak = (level:number)=>level===1 || level===2
  for (const key of entryIndex(six).words.keys()) {
    if (!fourWords.has(key)) {
      result.extra.push(key)
      result.unmastered.push(key)
      continue
    }
    const previous = levelOf(latest.get(cet4Id)!.get(key),now)
    if (previous!==4) result.unmastered.push(key)
    if (weak(previous) || weak(levelOf(latest.get(cet6Id)!.get(key),now))) result.weak.push(key)
  }
  return result
}
