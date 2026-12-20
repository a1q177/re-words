import { useState } from 'react'
import { BookOpen, BookPlus, LibraryBig, Upload } from 'lucide-react'
import type { Book } from './model.ts'
import { loadCollegeBook } from './storage.ts'
import { Landscape } from './Cards.tsx'
import { Dialog, Listen, SenseContent } from './ui.tsx'
import { Word } from './Word.tsx'

export type Install = (book: Book) => void
const samples = ['account for', 'minute', 'retain']

export function College({ install, first = false }: { install: Install; first?: boolean }) {
  const [preview, setPreview] = useState<Book>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [index, setIndex] = useState(0)
  const entry = preview?.entries.find(e => e.word === samples[index])
  async function open(readOnly: boolean) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const book = await loadCollegeBook()
      if (readOnly) { setIndex(0); setPreview(book) }
      else install(book)
    } catch {
      setError('暂时无法打开词书，请重新连接网络后重试。')
    } finally { setBusy(false) }
  }
  const add = <button className="button primary install-book" disabled={busy} onClick={() => void open(false)}>
    <BookPlus size={18}/>{busy ? '正在打开…' : '加入我的词书'}
  </button>

  return <>
    <section className={'college' + (first ? ' first-book' : '')} aria-label="内置词书">
      <div className="cloth-book" aria-hidden="true">
        <div><small>词 页</small><strong>大学英语</strong><span>精读词汇</span><Landscape/></div>
      </div>
      <div className="college-copy">
        <div className="edition"><LibraryBig size={16}/>内置词书 · 补充版</div>
        <h2>大学英语 · 精读词汇</h2>
        <p className="college-count">998 个词和短语 · 32 个小节</p>
        <p className="college-description">1,138 个义项，含 124 个补充义项。每个义项都有双语例句、音标和谐音助记。</p>
        <div className="college-actions">{add}
          <button className="button secondary" disabled={busy} onClick={() => void open(true)}><BookOpen size={17}/>试读</button>
        </div>
        {error && <p className="inline-error" role="alert">{error}</p>}
      </div>
    </section>
    {first && <a className="own-words" href="#/import"><Upload size={19}/><strong>导入自己的词书</strong><span>选择 TXT 文件或直接粘贴文本</span></a>}
    {entry && <Dialog title="试读 · 大学英语" onClose={() => setPreview(undefined)}>
      <div className="dialog-body sample-page">
        <div className="sample-tabs">{samples.map((word, i) =>
          <button key={word} aria-pressed={i === index} onClick={() => setIndex(i)}>{word}</button>)}</div>
        <div className="listen-row"><Word as="h3" text={entry.word}/><Listen text={entry.word} label="朗读词头"/></div>
        {entry.senses.map(s => <article key={s.id}>
          <div><span className="chip chip-muted">{s.origin === 'book' ? entry.chapter : '补充义项'}</span> /{s.ipa}/</div>
          <strong>{s.pos} {s.zh}</strong>
          <SenseContent sense={s}/>
        </article>)}
      </div>
      <div className="dialog-actions"><button className="button secondary" onClick={() => setPreview(undefined)}>返回</button>{add}</div>
    </Dialog>}
  </>
}
