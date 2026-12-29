import { bookProgress, dayKey, shiftDay } from './learning.ts'
import { randomOrder, sharedPurposes, startReview, wordKey } from './model.ts'
import type { Data, Session, StudyItem, Book, Entry } from './model.ts'
import { choiceQuestion, clozePrompt, isChoice, sameSpelling, taskMeaning } from './quiz.ts'

export type Pool = 'starred' | 'mistakes' | 'all' | 'recent'
export type Exercise = typeof sharedPurposes[number]
export type PracticeRow = { book: Book; entries:Entry[]; word:string; key:string; meaning:string; misses:number; level:number; item:StudyItem }

export function collectWords(data:Data, now:Date, bookId:string) {
  const rows:Record<Pool,PracticeRow[]> = {starred:[],mistakes:[],recent:[],all:[]}
  const since = dayKey(shiftDay(now,-6))
  const today = dayKey(now)
  for (const book of data.books) {
    if (bookId && book.id!==bookId) continue
    for (const {word,key,entries,level,misses,lastMiss} of bookProgress(book,data.events,now).words) {
      function row(group:Entry[], senseId?:string):PracticeRow {
        const meaning=taskMeaning(group,senseId)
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
        const mistake=owner?row([owner],id):all
        rows.mistakes.push(mistake)
        if (lastMiss) {
          const missed = dayKey(new Date(lastMiss.occurredAt))
          if (missed>=since && missed<=today) rows.recent.push(mistake)
        }
      }
    }
  }
  rows.starred.sort((a,b)=>Date.parse(b.entries[0].mark!.changed)-Date.parse(a.entries[0].mark!.changed))
  for (const list of [rows.mistakes,rows.recent]) list.sort((a,b)=>b.misses-a.misses || a.level-b.level)
  return rows
}

export const exerciseLabels={starred:'生词本',mistakes:'错词本',spelling:'拼写',dictation:'听写',
  enZh:'英译中', zhEn:'中译英', cloze:'例句填空', confusable:'易混词辨析', rapid:'限时回忆'}
export function exercise(rows:PracticeRow[], mode:Exercise, shuffle:boolean, limit:number):Session {
  const items: StudyItem[] = []
  const round = startReview(items,exerciseLabels[mode]+'练习')
  for (const {book,entries,item,meaning} of shuffle?randomOrder(rows):rows) {
    if (items.length>=limit) break
    if (mode==='spelling' && !meaning) continue
    if (mode==='cloze' && !clozePrompt(entries,item.senseId)) continue
    if (isChoice(mode) && !choiceQuestion(book,entries,item.senseId,mode,round.id)) continue
    items.push(item)
  }
  return {...round, purpose:mode, shuffled:shuffle, cardStyle:'word'}
}

export function checkSpelling(input:string,word:string) {
  return !!input.trim() && sameSpelling(wordKey(input),wordKey(word))
}

export function writingRating(input:string,word:string,seenAnswer:boolean) {
  return !checkSpelling(input,word) ? 'again' : seenAnswer ? 'hard' : 'known'
}
