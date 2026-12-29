import { updateMark } from './marks.ts'
import { makeId, wordKey, type Book, type Entry } from './model.ts'

export type Hit = { book: Book; entry: Entry; meaning: string }

// Edits replace the book object. Cache only while that version is in use.
function indexBook(book: Book) {
  return book.entries.map(entry=>({
    entry, word:wordKey(entry.word),
    senses:entry.senses.map(s=>({zh:wordKey(s.zh),en:wordKey(s.en)}))
  }))
}
const indices = new WeakMap<Book,ReturnType<typeof indexBook>>()

// Same headword in two books or chapters may have completely different senses.
export function searchBooks(books: Book[], query: string, preview=false): Hit[] {
  const key = wordKey(query)
  if (!key) return []
  const buckets: Hit[][] = [[], [], [], []]
  // In the preview a word needs just one slot, regardless of how many
  // books contain it. Keep room for better matches from later books.
  const seen=preview ? new Set<string>() : null
  const limit=4
  for (const book of books) {
    let index = indices.get(book)
    if (!index) {
      index = indexBook(book)
      indices.set(book,index)
    }
    for (const {entry,word,senses} of index) {
      const rank = word === key ? 0 : word.startsWith(key) ? 1 : word.includes(key) ? 2 : 3
      const bucket=buckets[rank]
      if (seen && (bucket.length>=limit || seen.has(word))) continue
      const at = rank < 3 ? 0 : senses.findIndex(s => s.zh.includes(key) || s.en.includes(key))
      if (at < 0) continue
      seen?.add(word)
      const sense = entry.senses[at]
      const meaning = rank === 3 && senses[at].en.includes(key) ? sense.en : sense.zh || sense.en
      bucket.push({ book, entry, meaning })
    }
  }
  return preview ? buckets.flat().slice(0,limit) : buckets.flat()
}

export const isEnglishQuery = (query: string) => /^[a-z]+(?:[ '-][a-z]+)*$/.test(wordKey(query))

export type Definition = { pos: string; text: string; example: string }

// Only accept text from the API. Audio URLs and other third-party resources are ignored.
export async function lookupEnglish(query: string, signal: AbortSignal): Promise<Definition[]> {
  const word = wordKey(query)
  if (!isEnglishQuery(word)) throw new Error('请输入英文单词或短语。')
  const res = await fetch('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(word),
    { signal, credentials:'omit', referrerPolicy:'no-referrer' })
  if (res.status === 404) return []
  if (!res.ok) throw new Error()
  const rows: unknown = await res.json()
  const results: Definition[] = []
  if (Array.isArray(rows)) for (const row of rows) {
    if (!Array.isArray(row?.meanings)) continue
    for (const sense of row.meanings) {
      if (!Array.isArray(sense?.definitions)) continue
      for (const def of sense.definitions) {
        if (typeof def?.definition !== 'string' || !def.definition.trim()) continue
        results.push({ pos: typeof sense.partOfSpeech === 'string' ? sense.partOfSpeech : '',
          text: def.definition, example: typeof def.example === 'string' ? def.example : '' })
        if (results.length === 12) return results
      }
    }
  }
  if (!results.length) throw new Error()
  return results
}

const irregular = new Map(Object.entries({
  went:'go',gone:'go',children:'child',men:'man',women:'woman',mice:'mouse',feet:'foot',teeth:'tooth',
  was:'be',were:'be',is:'be',am:'be',are:'be',been:'be',had:'have',has:'have',did:'do',done:'do',
  made:'make',took:'take',taken:'take',gave:'give',given:'give',saw:'see',seen:'see',knew:'know',known:'know',
  bought:'buy',brought:'bring',better:'good',best:'good',worse:'bad',worst:'bad',wrote:'write',written:'write',
  thought:'think',ran:'run',ate:'eat',eaten:'eat',spoke:'speak',spoken:'speak',found:'find',felt:'feel',
  grew:'grow',grown:'grow',came:'come',said:'say',told:'tell',left:'leave',kept:'keep',met:'meet',
  caught:'catch',taught:'teach',lost:'lose',got:'get',gotten:'get',became:'become',built:'build',held:'hold',
}))

function roots(key:string) {
  const forms = [irregular.get(key)]
  if (/(ies|ied)$/.test(key)) forms.push(key.slice(0,-3)+'y')
  if (key.endsWith('es')) forms.push(key.slice(0,-2))
  if (key.endsWith('s')) forms.push(key.slice(0,-1))
  const stem = key.replace(/(ing|ed|er|est)$/,'')
  if (stem!==key && stem.length>=2) {
    forms.push(stem,stem+'e')
    if (/(.)\1$/.test(stem)) forms.push(stem.slice(0,-1))
    if (stem.endsWith('i')) forms.push(stem.slice(0,-1)+'y')
  }
  return forms
}

// One missing, extra, swapped or mistyped letter. Never auto-replace the input.
function near(a:string,b:string) {
  if (Math.abs(a.length-b.length)>1) return false
  let i=0
  while (i<a.length && a[i]===b[i]) i++
  if (a.length!==b.length) return a.slice(i+Number(a.length>b.length))===b.slice(i+Number(b.length>a.length))
  return a.slice(i+1)===b.slice(i+1) ||
    (a[i]===b[i+1] && a[i+1]===b[i] && a.slice(i+2)===b.slice(i+2))
}

export function suggestions(books: Book[], query:string) {
  const key=wordKey(query)
  if (!/^[a-z]{3,48}$/.test(key)) return []
  const words=new Set<string>()
  for (const book of books) {
    const index=indices.get(book) ?? indexBook(book)
    indices.set(book,index)
    for (const row of index) words.add(row.word)
  }
  if (words.has(key)) return []
  const forms=new Set<string>()
  for (const root of roots(key)) if(root && (words.has(root) || basics.has(root))) forms.add(root)
  if (!forms.size && key.length>=4) for(const word of words) {
    if (near(key,word)) forms.add(word)
    if (forms.size===4) break
  }
  return [...forms]
}

export const onlineBookId='ciye-online-words'
export function saveDefinition(books:Book[],query:string,definitions:Definition[],now=new Date()):Book[] {
  const word=wordKey(query)
  if (!isEnglishQuery(word) || !definitions.length) return books
  const changed=now.toISOString()
  const book=books.find(b=>b.id===onlineBookId) ?? {id:onlineBookId,title:'联网查词收藏',entries:[],createdAt:changed}
  const existing=book.entries.find(e=>wordKey(e.word)===word)
  if (existing?.mark?.star) return books
  const preferred=onlineBookId+':'+word
  const id=book.entries.some(entry=>entry.id===preferred)?makeId():preferred
  const entry:Entry=existing ?? {
    id,word,chapter:'',flags:[],senses:definitions.map(({pos,text,example},i)=>({
      id:id+':'+i,origin:'book',zh:'',en:text,pos,ipa:'',mnemonic:'',evidence:[],
      examples:example ? [{en:example,zh:'',source:'Free Dictionary API'}] : []
    }))
  }
  const marked={...entry,mark:updateMark(entry.mark,{color:'',note:'',...entry.mark,star:true,changed},changed)}
  const next={...book,entries:existing?book.entries.map(e=>e===existing?marked:e):[...book.entries,marked]}
  return books.includes(book)?books.map(b=>b===book?next:b):[...books,next]
}

// Common lemmas are often absent from exam lists. Offer a short offline gloss
// even before an optional online lookup, without installing another book.
const basics = new Map(Object.entries({
  go:'去，前往',child:'孩子',man:'男人',woman:'女人',mouse:'老鼠，鼠标',foot:'脚，英尺',tooth:'牙齿',
  be:'是，存在',have:'有，拥有',do:'做',make:'制作，使得',take:'拿，带走',give:'给，给予',
  see:'看见，理解',know:'知道，认识',buy:'购买',bring:'带来',good:'好的',bad:'坏的',write:'写',
  think:'思考，认为',run:'跑，运行',eat:'吃',speak:'说，讲话',find:'找到，发现',feel:'感到',
  grow:'生长，种植',come:'来',say:'说',tell:'告诉',leave:'离开，留下',keep:'保留，保持',meet:'遇见，会面',
  catch:'接住，赶上',teach:'教',lose:'失去，输掉',get:'获得，变得',become:'成为',build:'建造',hold:'握住，举行',
  study:'学习，研究',read:'阅读',walk:'走路，散步',learn:'学习，学会',play:'玩，演奏',work:'工作，起作用',
  sit:'坐',stop:'停止',swim:'游泳',sleep:'睡觉',watch:'观看，手表',use:'使用，用途',try:'尝试',like:'喜欢，像',
}))
export const basicMeaning=(word:string)=>basics.get(wordKey(word))
