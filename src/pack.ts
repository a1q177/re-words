import type { Book, Data, Entry } from './model.ts'

export const collegeId = 'campus-personal-01'
export const textbookBId = 'ciye-textbook-b'
export const cet4Id = 'ciye-cet4'
export const cet6Id = 'ciye-cet6'
export const builtinIds: readonly string[] = [collegeId, textbookBId, cet4Id, cet6Id]

// The bundled templates are JSON. Some mobile browsers predate structuredClone.
function copyTemplate(book: Book): Book {
  return typeof structuredClone === 'function' ? structuredClone(book) : JSON.parse(JSON.stringify(book))
}

// Accept the published book only. Never import the template's history or preferences.
export function addCollegeBook(saved: Data, template: Book, now = new Date()): Data {
  if (template.id !== collegeId || !template.entries.length) throw new Error('词书不完整')
  if (saved.books.some(book => book.id === collegeId)) return saved
  const book = { ...copyTemplate(template), title: '大学英语 · 精读词汇', createdAt: now.toISOString() }
  return { ...saved, books: [...saved.books, book], settings: { ...saved.settings, packRevision: 3 } }
}

// A private edition may contain one embedded book. Never replace personal edits or sessions.
export function applyPack(saved: Data | undefined, pack: Data, previous?: Data): Data {
  if (!saved) return pack
  const revision = pack.settings.packRevision ?? 1
  if ((saved.settings.packRevision ?? 0) >= revision) return saved
  const incoming = pack.books[0]
  const existing = saved.books.find(b => b.id === incoming.id)
  const settings = { ...saved.settings, packRevision: revision }
  if (!existing) {
    const books = saved.settings.packRevision ? saved.books : [...saved.books, incoming]
    return { ...saved, books, settings }
  }
  const byId = new Map(incoming.entries.map(entry => [entry.id, entry]))
  const baseline = new Map(previous?.books[0]?.entries.flatMap(entry => entry.senses.map(s => [s.id, s] as const)))
  const entries = existing.entries.map(entry => {
    const match = byId.get(entry.id)
    if (!match || match.word !== entry.word) return entry
    const senses = entry.senses.map(sense => {
      const added = match.senses.find(candidate => candidate.id === sense.id)
      const prior = baseline.get(sense.id)
      if (!added || (sense.zh !== added.zh && sense.zh !== prior?.zh)) return sense
      const merged = { ...sense }
      for (const key of ['zh', 'pos', 'en', 'ipa', 'mnemonic'] as const) {
        if (prior ? sense[key] === prior[key] : !sense[key]) merged[key] = added[key]
      }
      if (!sense.soundHint && added.soundHint) merged.soundHint = added.soundHint
      if (!sense.examples.length || JSON.stringify(sense.examples) === JSON.stringify(prior?.examples)) {
        merged.examples = added.examples
      }
      return merged
    })
    const ids = new Set(senses.map(s => s.id))
    return { ...entry, senses: [...senses, ...match.senses.filter(s => s.origin === 'supplement' && !ids.has(s.id))] }
  })
  return { ...saved, books: saved.books.map(b => b === existing ? { ...b, entries } : b), settings }
}

export function cetBook(id: string, rows: string[][]): Book {
  if (![cet4Id,cet6Id].includes(id) || !rows.length) throw new Error('词书不完整')
  const title = id===cet4Id ? '大学英语四级' : '大学英语六级'
  const entries = rows.map(([word,zh,ipa,pos],i): Entry => {
    if (!word || !zh) throw new Error('词条不完整')
    const key = id+'-'+word
    return { id:key, word, chapter:'U'+(Math.floor(i/50)+1), flags:[],
      senses:[{id:key+'-sense', zh, ipa, pos, en:'', origin:'book', examples:[], mnemonic:'', evidence:[]}] }
  })
  return { id, title, entries, createdAt:new Date().toISOString() }
}

export function installBook(data: Data, book: Book): Data {
  if (book.id === collegeId) return addCollegeBook(data,book)
  if (!builtinIds.includes(book.id) || !book.entries.length) throw new Error('词书不完整')
  if (data.books.some(b=>b.id===book.id)) return data
  // Textbook templates are cached across installs. CET loaders build fresh entries each time.
  const copy = book.id === textbookBId ? copyTemplate(book) : book
  return { ...data, books:[...data.books,{...copy,createdAt:new Date().toISOString()}] }
}

export function upgradeHints(data: Data, template: Book, old: Record<string,string>): Data {
  if (template.id !== collegeId || !data.books.some(b=>b.id===collegeId)) return data
  const hints = new Map(template.entries.flatMap(e=>e.senses.map(s=>[s.id,{word:e.word, hint:s.soundHint}] as const)))
  const books = data.books.map(book=>book.id!==collegeId ? book : { ...book,
    entries:book.entries.map(entry=>({ ...entry, senses:entry.senses.map(s=>{
      const next = hints.get(s.id)
      if (!next?.hint || next.word!==entry.word || !old[s.id] || s.soundHint!==old[s.id]) return s
      return { ...s, soundHint:next.hint }
    }) }))
  })
  return { ...data, books, settings:{ ...data.settings, packRevision:3 } }
}

export type CetContent = {
  examples: Record<string, [string, string, string]>
  hints: Record<string, string>
}

export function needsCetContent(book: Book) {
  return (book.id === cet4Id || book.id === cet6Id) && (book.cetRevision ?? 0) < 1
}

// Keep IDs, personal entries, edits, bookmarks and all references in review history intact.
// Record the migration once, so intentionally clearing a field later also persists.
export function withCetContent(book: Book, { examples, hints }: CetContent): Book {
  if (!needsCetContent(book)) return book
  const entries = book.entries.map(entry => {
    if (entry.id !== book.id+'-'+entry.word) return entry
    const senses = entry.senses.map(s => {
      if (s.id !== entry.id+'-sense' || s.origin !== 'book') return s
      const example = examples[entry.word]
      const mnemonic = hints[entry.word]
      if (!Array.isArray(example) || !example[0] || !example[1] || !example[2] || typeof mnemonic !== 'string' || !mnemonic)
        throw new Error('词书内容不完整')
      const [en, zh, source] = example
      return { ...s, examples:s.examples.length ? s.examples : [{ en, zh, source }], mnemonic:s.mnemonic || mnemonic }
    })
    return { ...entry, senses }
  })
  return { ...book, entries, cetRevision:1 }
}
