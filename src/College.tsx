import { GlassButton } from './GlassControls.tsx'
import { NavLens } from './NavLens.tsx'
import { ShelfGlass } from './GlassEffects.tsx'
import { useState } from 'react'
import { BookOpen, Plus } from 'lucide-react'
import type { Book, BookCover } from './model.ts'
import { loadCollegeBook } from './storage.ts'
import { loadCetBook } from './cetResources.ts'
import { collegeId, textbookBId, cet4Id, cet6Id } from './pack.ts'
import four from './cet4.json?url'
import six from './cet6.json?url'
import { Dialog, EntryPreview } from './ui.tsx'

export type Install = (book: Book) => void
export const catalog = [
  { id:collegeId, name:'大学英语 · 精读词汇', count:'998', code:'Aa', accent:'indigo', series:'READ',
    note:'双语例句 · 谐音联想 · 32 个小节', samples:['account for','minute','retain'], load:()=>loadCollegeBook() },
  { id:textbookBId, name:'大学英语 · B 版教材', count:'1,346', code:'B', accent:'amber', series:'READ',
    note:'双语例句 · 朗读 · 助记 · 10 个单元 · 50 个小节', samples:['agency','take it easy','discipline'], load:()=>loadCollegeBook(textbookBId) },
  { id:cet4Id, name:'大学英语四级', count:'3,848', code:'4', accent:'sea', series:'CET',
    note:'双语例句 · 朗读 · 助记 · 77 个单元', samples:['abandon','access','retain'], load:()=>loadCetBook(cet4Id,four) },
  { id:cet6Id, name:'大学英语六级', count:'5,407', code:'6', accent:'plum', series:'CET',
    note:'双语例句 · 朗读 · 助记 · 109 个单元', samples:['abide','impact','interpret'], load:()=>loadCetBook(cet6Id,six) },
]
type Volume = typeof catalog[number]

export function CetCredits() {
  return <p className="source-line">四、六级按 ECDICT 标签整理，有部分重合，供备考参考。
    <a href="./CET-NOTICES.txt" target="_blank" rel="noreferrer">词表来源</a> ·
    <a href="./CET-EXAMPLES.txt" target="_blank" rel="noreferrer">例句来源</a> ·
    <a href="./CET-HINTS.txt" target="_blank" rel="noreferrer">助记说明</a>
  </p>
}

export function Cover({id,cover}: {id: string; cover?:Omit<BookCover,'changed'>}) {
  if (cover?.image) return <span aria-hidden="true" className="volume"><img src={cover.image} alt=""/></span>
  const info = catalog.find(v=>v.id===id)
  const illustrated = info && !cover?.color && !cover?.label
  return <span aria-hidden="true" className={'volume '+(cover?.color ?? info?.accent ?? 'umber')+(illustrated?' illustrated':'')}>
    <span>{info?.series ?? 'MY'}</span>
    <b className={cover?.label ? 'letters-'+Array.from(cover.label).length : undefined}>{cover?.label || info?.code || <BookOpen size={26}/>}</b>
    <svg viewBox="0 0 90 52" fill="none" stroke="currentColor" strokeWidth=".9">
      {Array.from({length:10},(_,i)=><path key={i} d={'M-4 '+(6+i*3)+' C24 '+(55+i*2)+' 50 '+(-18+i*3)+' 95 '+(16+i*4)}/>)}
    </svg>
  </span>
}

export function College({ install, books=[], only }: { install: Install; books?:Book[]; only?:string }) {
  const [preview, setPreview] = useState<{book:Book; volume:Volume}>()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [index, setIndex] = useState(0)
  async function open(v:Volume, readOnly:boolean) {
    if (busy) return
    setBusy(v.id)
    setError('')
    try {
      const book = await v.load()
      if (readOnly) { setIndex(0); setPreview({book,volume:v}) }
      else install(book)
    } catch { setError('未能打开词书，请检查网络后再试。') }
    finally { setBusy('') }
  }
  const available = catalog.filter(v=>(!only || only===v.id) && !books.some(b=>b.id===v.id))
  if (!available.length) return null
  const samples = preview?.volume.samples.map((word,i)=>preview.book.entries.find(e=>e.word===word) ?? preview.book.entries[i])
  const entry = samples?.[index]
  return <section className="catalog">
    <div className="section-head"><h2>内置词书</h2><span className="quiet">可先试读，进度单独保存</span></div>
    <div className="volumes" data-count={available.length}>{available.map(v=><article key={v.id} className="volume-option" data-accent={v.accent}>
      <ShelfGlass/>
      <button className="cover-hit" aria-label={'试读'+v.name} disabled={!!busy} onClick={()=>void open(v,true)}><Cover id={v.id}/></button>
      <div><h3>{v.name}</h3><p>{v.count} 个词 · {v.note.split(' · ')[0]}</p>
        <div className="volume-actions">
          <GlassButton material="clear" className="button compact primary" disabled={!!busy} aria-label={'加入'+v.name} onClick={()=>void open(v,false)}><Plus size={15}/>{busy===v.id?'加载中':'加入词书'}</GlassButton>
          <button className="text-link" disabled={!!busy} onClick={()=>void open(v,true)}><BookOpen className="glass-only" size={16} aria-hidden="true"/>试读</button>
        </div>
      </div>
    </article>)}</div>
    {error && <p role="alert" className="inline-error">{error}</p>}
    {available.some(v=>v.series==='CET') && <CetCredits/>}
    {preview && entry && <Dialog title={preview.volume.name+' · 试读'} onClose={()=>setPreview(undefined)}>
      <div className="dialog-body sample-page">
        <p className="quiet">{preview.volume.count} 个词 · {preview.volume.note}{preview.volume.series==='CET' && ' · 按字母排序，每单元至多 50 词'}</p>
        <div className="sample-tabs"><NavLens active={index}/>{samples?.map((s,i)=>
          <button key={s.id} aria-pressed={i===index} onClick={()=>setIndex(i)}>{s.word}</button>)}</div>
        <EntryPreview key={entry.id} entry={entry}/>
      </div>
      <div className="dialog-actions"><GlassButton className="button secondary" onClick={()=>setPreview(undefined)}>返回</GlassButton>
        <GlassButton className="button primary" onClick={()=>{ setPreview(undefined); install(preview.book) }}>加入我的词书</GlassButton></div>
    </Dialog>}
  </section>
}
