import type { Book, Data } from './model.ts'
import { cetBook, needsCetContent, withCetContent } from './pack.ts'
import type { CetContent } from './pack.ts'
import examplesUrl from './cetExamples.json?url'
import hintsUrl from './cetHints.json?url'

async function read<T>(url: string): Promise<T> {
  const response = await fetch(url)
  if (!response.ok) throw new Error('词书下载失败')
  return response.json()
}

// Both volumes use the same dictionary. Only request it for preview, install or migration.
let pending: Promise<CetContent> | undefined
function content() {
  pending ??= Promise.all([read<CetContent['examples']>(examplesUrl), read<CetContent['hints']>(hintsUrl)])
    .then(([examples, hints]) => ({ examples, hints }))
    .catch(error => { pending = undefined; throw error })
  return pending
}

export async function loadCetBook(id: string, url: string): Promise<Book> {
  const [rows, dictionary] = await Promise.all([read<string[][]>(url), content()])
  return withCetContent(cetBook(id, rows), dictionary)
}

export async function upgradeCet(data: Data, warn?: (message:string) => void): Promise<Data> {
  if (!data.books.some(needsCetContent)) return data
  try {
    const dictionary = await content()
    return { ...data, books:data.books.map(book => withCetContent(book, dictionary)) }
  } catch {
    warn?.('四六级例句和助记暂时无法更新，已保留原词书，下次打开时会重试。')
    return data
  }
}
