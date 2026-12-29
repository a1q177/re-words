import { bookProgress } from './learning.ts'
import { randomOrder, startReview, wordKey } from './model.ts'
import type { Data, Session, StudyItem, Book, Entry } from './model.ts'

export type Pool = 'starred' | 'mistakes' | 'all'
export type Exercise = 'starred' | 'mistakes' | 'spelling' | 'dictation'
export type PracticeRow = { book: Book; entries:Entry[]; word:string; key:string; meaning:string; misses:number; level:number; item:StudyItem }

export function collectWords(data:Data, now:Date, bookId:string) {
  const rows:Record<Pool,PracticeRow[]> = {starred:[],mistakes:[],all:[]}
  for (const book of data.books) {
    if (bookId && book.id!==bookId) continue
    for (const {word,key,entries,level,misses,lastMiss} of bookProgress(book,data.events,now).words) {
      function row(group:Entry[], senseId?:string):PracticeRow {
        const senses=group.flatMap(entry=>entry.senses).filter(s=>!senseId || s.id===senseId)
        const meaning=senses.map(s=>s.zh || s.en).filter(Boolean).join(' / ')
        const item:StudyItem={entryIds:group.map(e=>e.id),target:{bookId:book.id,kind:'word',id:key}}
        if (senseId) {
          item.target={bookId:book.id,kind:'sense',id:senseId}
          item.senseId=senseId
        }
        return {book,word,key,entries:group,meaning,misses,level,item}
      }
      const all=row(entries)
      rows.all.push(all)
      const starred=entries.filter(e=>e.mark?.star)
      if (starred.length) rows.starred.push(row(starred))
      if (misses) {
        const id=lastMiss?.target.kind==='sense' ? lastMiss.target.id : undefined
        const owner=id && entries.find(e=>e.senses.some(s=>s.id===id))
        rows.mistakes.push(owner?row([owner],id):all)
      }
    }
  }
  rows.starred.sort((a,b)=>Date.parse(b.entries[0].mark!.changed)-Date.parse(a.entries[0].mark!.changed))
  rows.mistakes.sort((a,b)=>b.misses-a.misses || a.level-b.level)
  return rows
}

export const exerciseLabels={starred:'生词本',mistakes:'错词本',spelling:'拼写',dictation:'听写'}
export function exercise(rows:PracticeRow[], mode:Exercise, shuffle:boolean, limit:number):Session {
  const items=(shuffle?randomOrder(rows):rows).slice(0,limit).map(r=>r.item)
  return {...startReview(items,exerciseLabels[mode]+'练习'), purpose:mode, shuffled:shuffle, cardStyle:'word'}
}

export function checkSpelling(input:string,word:string) {
  return !!input.trim() && wordKey(input)===wordKey(word)
}

export function writingRating(input:string,word:string,seenAnswer:boolean) {
  return !checkSpelling(input,word) ? 'again' : seenAnswer ? 'hard' : 'known'
}
