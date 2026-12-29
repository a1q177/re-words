import { makeId, newSense, wordKey } from './model.ts'
import type { Book, Entry, Sense } from './model.ts'

export type SourceText = { name: string; text: string }
export type ImportPreview = { entries: Entry[]; rows: number; duplicates: number }
const chapterCode = /U\d{1,3}(?:[RL]\d{1,3}|T[ABC])?/
export const validChapter = new RegExp('^' + chapterCode.source + '$', 'i')
const chapterSuffix = new RegExp('(?:^|\\s)(' + chapterCode.source + ')\\s*$', 'i')
const han = /\p{Script=Han}/u
const posSource = '(?:adj|adv|conj|prep|pron|interj|abbr|num|art|vt|vi|ad|v|n|a)'
const posAtStart = new RegExp(`^(${posSource})\\.\\s*`, 'i')
const posAfterTranslation = new RegExp(`(?:[\\p{Script=Han}；，。！？：）\\s])(?:\\/([^/]+)\\/\\s*)?(${posSource})\\.(?=\\s*[A-Za-z(\\p{Script=Han}])`, 'giu')
const separated = /\t+|\s+\|\s+/
const glossStarts = /\s+(?=(?:a|an|the)\s+(?:[a-z]+\s+){1,}|(?:be|make|have|become|come|start|use|do|give|keep|put|occur|take|say|show|get|work|provide|move|grow|form|cause|leave|carry|turn|stop|deal|continue|used|decrease|increase|very|not)\s+[a-z])/ig

function isPronunciation(value: string) {
  return !/\b(?:sth|sb)\./i.test(value) &&
    /^[\p{L}\p{M}\s'‘’ˈˌː:.,()·-]{1,75}$/u.test(value.trim())
}

function splitDefinitions(body: string, ipa: string): Sense[] {
  const pieces: { text: string; ipa: string; pos?: string }[] = []
  let start = 0
  let options: { ipa: string; pos?: string } = { ipa }
  for (const match of body.matchAll(posAfterTranslation)) {
    const index = (match.index ?? 0) + 1
    if (index === 1 || !han.test(body.slice(start, index)) ||
      (match[1] && !isPronunciation(match[1]))) continue
    pieces.push({ text: body.slice(start, index), ...options })
    options = { ipa: match[1]?.trim() || ipa, pos: match[2] }
    start = index - 1 + match[0].length
  }
  pieces.push({ text: body.slice(start), ...options })
  return pieces.map((piece) => {
    let text = piece.text.trim().replace(/^[:：;；\s]+/, '')
    const detected = text.match(posAtStart)
    if (detected) text = text.slice(detected[0].length)
    const firstHan = text.search(han)
    const startZh = firstHan > 0 && /[（(【［]/.test(text[firstHan - 1]) ? firstHan - 1 : firstHan
    const cleanEnd = (value: string) => value.replace(/[：:；;\s]+$/, '').trim()
    return {
      ...newSense(), ipa: piece.ipa, pos: (piece.pos ?? detected?.[1] ?? '').toLowerCase(),
      en: cleanEnd(startZh < 0 ? text : text.slice(0, startZh)),
      zh: cleanEnd(startZh < 0 ? '' : text.slice(startZh)),
    }
  })
}

function cleanHead(raw: string) {
  return raw.trim().replace(/\s*[*@®]+[A-Z]?\s*$/, '').replace(/\s+/g, ' ')
}

function parseRow(raw: string, name: string, line: number): Entry {
  let remainder = raw.replace(/^\uFEFF/, '').trim()
  const chapterMatch = remainder.match(chapterSuffix)
  const chapter = chapterMatch?.[1].toUpperCase() ?? ''
  if (chapterMatch) remainder = remainder.slice(0, chapterMatch.index).trim()
  let ipa = ''
  let word = ''
  let body = ''
  const flags: string[] = []
  const columns = remainder.split(separated)
  if (columns.length > 1) {
    word = cleanHead(columns.shift() ?? '')
    if (columns[0]?.startsWith('/') && columns[0]?.endsWith('/')) ipa = columns.shift()!.slice(1, -1).trim()
    body = columns.join(' ')
  } else {
    const matches = [...remainder.matchAll(/\/([^/]+)\//g)]
    const sound = matches.find((token) =>
      isPronunciation(token[1]) && !han.test(remainder.slice(0, token.index)))
    if (sound && sound.index !== undefined) {
      word = cleanHead(remainder.slice(0, sound.index))
      ipa = sound[1].trim()
      body = remainder.slice(sound.index + sound[0].length).trim()
      // Some scans put just one part of a multiword head after its pronunciation.
      const midPhrase = !posAtStart.test(body) && body.match(/^([A-Za-z'-]+)\s*(?=[（(\p{Script=Han}])/u)
      if (midPhrase) {
        word = `${word} ${midPhrase[1]}`
        body = body.slice(midPhrase[0].length).trim()
        flags.push('音标与短语边界待核对')
      }
      if (/[':]/.test(ipa) && !/[ˈː]/.test(ipa)) flags.push('音标格式待核对')
    } else {
      const firstHan = remainder.search(han)
      const sign = firstHan > 0 && /[（(【［]/.test(remainder[firstHan - 1]) ? firstHan - 1 : firstHan
      const leading = (sign < 0 ? remainder : remainder.slice(0, sign)).trim()
      const definition = sign < 0 ? '' : remainder.slice(sign).trim()
      const boundary = [...leading.matchAll(glossStarts)].find((match) =>
        (match.index ?? 0) > 1 && leading.slice(0, match.index).trim().split(/\s+/).length >= 2)
      if (boundary?.index !== undefined) {
        word = cleanHead(leading.slice(0, boundary.index))
        body = `${leading.slice(boundary.index).trim()} ${definition}`.trim()
      } else {
        word = cleanHead(leading)
        body = definition
      }
      if (/\s/.test(leading)) flags.push('词头边界待核对')
    }
  }
  if (!word) {
    word = `待核对第 ${line} 行`
    flags.push('没有识别到词头')
  }
  const senses = splitDefinitions(body, ipa)
  if (!senses.some((sense) => sense.zh)) flags.push('中文释义待补充')
  if (!chapter) flags.push('未分组')
  if (/[\uFFFD]/.test(raw)) flags.push('可能存在编码问题')
  return { id: makeId(), word, chapter, flags, senses, source: { name, line, raw } }
}

export function previewImport(files: SourceText[], pasted = ''): ImportPreview {
  const inputs = [...files].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
  if (pasted.trim()) inputs.push({ name: '粘贴文本', text: pasted })
  const entries: Entry[] = []
  const seen = new Set<string>()
  let rows = 0
  for (const { name, text } of inputs) {
    for (const [index, raw] of text.split(/\r\n?|\n/).entries()) {
      if (!raw.trim()) continue
      rows++
      const key = raw.trim().normalize('NFC')
      if (seen.has(key)) continue
      seen.add(key)
      entries.push(parseRow(raw, name, index + 1))
    }
  }
  return { entries, rows, duplicates: rows - entries.length }
}

export function makeBook(name: string, entries: Entry[]): Book {
  return { id: makeId(), title: name.trim(), createdAt: new Date().toISOString(), entries }
}

// File and QR sync intentionally omit the raw TXT. Match the parsed fields
// too, retaining distinct pronunciations, parts of speech and chapters.
export function newImportEntries(book: Book, entries: Entry[]) {
  const sources = new Set<string>()
  const definitions = new Set<string>()
  const clean = (s: string) => s.trim().replace(/\s+/g, ' ').normalize('NFC')
  const definition = (entry: Entry) => JSON.stringify([wordKey(entry.word), clean(entry.chapter),
    entry.senses.map(s => [clean(s.pos), clean(s.ipa), clean(s.zh), clean(s.en)])])
  for (const entry of book.entries) {
    if (entry.source) sources.add(entry.source.raw.trim().normalize('NFC'))
    definitions.add(definition(entry))
  }
  return entries.filter((entry) => {
    const raw = entry.source?.raw.trim().normalize('NFC')
    if (raw && sources.has(raw)) return false
    const key = definition(entry)
    if (definitions.has(key)) return false
    if (raw) sources.add(raw)
    definitions.add(key)
    return true
  })
}

export function appendImport(book: Book, entries: Entry[]) {
  const added = newImportEntries(book, entries)
  if (!added.length) return { book, added: 0 }
  return { book: { ...book, entries: [...book.entries, ...added] }, added: added.length }
}

export async function readFileText(file: Blob) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes) }
  catch { return new TextDecoder('gb18030').decode(bytes) }
}
