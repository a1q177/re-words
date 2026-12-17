import type { Book, Data } from './model.ts'

export const collegeId = 'campus-personal-01'

// Accept the published book only. Never import the template's history or preferences.
export function addCollegeBook(saved: Data, template: Book, now = new Date()): Data {
  if (template.id !== collegeId || !template.entries.length) throw new Error('词书不完整')
  if (saved.books.some(book => book.id === collegeId)) return saved
  const book = { ...structuredClone(template), title: '大学英语 · 精读词汇', createdAt: now.toISOString() }
  return { ...saved, books: [...saved.books, book], settings: { ...saved.settings, packRevision: 2 } }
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
