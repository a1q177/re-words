import { useEffect, useMemo, useState } from 'react'
import { BookOpenText, Bookmark, Filter, Pencil, Plus, Search, WalletCards } from 'lucide-react'
import { emptyScope, filterEntries, groupEntries, makeId, newSense, startCards, startReading } from './model.ts'
import type { Book, CardStyle, Entry, Session } from './model.ts'
import { cet4Id, cet6Id, collegeId, textbookBId } from './pack.ts'
import { CetCredits } from './College.tsx'
import { chapterLabel, Dialog, Empty, Listen, numberLabel, Select, EntryPreview } from './ui.tsx'
import { Word } from './Word.tsx'
import { remember } from './preferences.ts'

export function BookPage({ book, mnemonics, start, edit, sessions, planned, plan }: { book: Book; mnemonics: boolean; start: (session: Session) => void; edit: (bookId: string, entry: Entry) => void; sessions: Session[]; planned:boolean; plan:()=>void }) {
  const [detail, setDetail] = useState<Entry>()
  const [scope, setScope] = useState(() => emptyScope(book.id))
  const [includeSupplements, setIncludeSupplements] = useState(book.id === collegeId)
  const [cardStyle, setCardStyle] = useState<CardStyle>('word')
  const [flaggedOnly, setFlaggedOnly] = useState(false)
  const [markedOnly, setMarkedOnly] = useState(false)
  const [page, setPage] = useState(0)
  const chapters = useMemo(() => [...new Set(book.entries.map((entry) => chapterLabel(entry.chapter)))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })), [book.entries])
  const units = [...new Set(chapters.flatMap((chapter) => chapter.match(/^U\d+/)?.[0] ?? []))]
  const matched = useMemo(() => filterEntries(book, scope), [book, scope])
  const words = useMemo(() => groupEntries(matched).length, [matched])
  const senses = matched.reduce((count, entry) => count + entry.senses.filter((sense) => includeSupplements || sense.origin === 'book').length, 0)
  const marked = matched.filter(e => e.mark?.star || e.mark?.note || e.mark?.color)
  const candidates = markedOnly ? marked : matched
  const shown = flaggedOnly ? candidates.filter(entry => entry.flags.length) : candidates
  const totalPages = Math.max(1, Math.ceil(shown.length / 25))
  const visiblePage = Math.min(page, totalPages - 1)
  const visible = shown.slice(visiblePage * 25, (visiblePage + 1) * 25)
  const extras = useMemo(()=>book.entries.some(e=>e.senses.some(s=>s.origin==='supplement')),[book])
  const examples = useMemo(()=>book.entries.some(e=>e.senses.some(s=>s.examples.length)),[book])
  useEffect(() => { remember('last-book', book.id) }, [book.id])
  return <>
    <div className="page-heading"><div><p className="context-label"><a href="#/books">我的词书</a> / 词书详情</p><h1>{book.title}</h1>
      <p className="page-intro">选择学习范围，再打开书本或卡片。</p></div>
      <button className="button secondary" onClick={() => edit(book.id, { id: makeId(), word: '', chapter: scope.unit === '未分组' ? '' : scope.unit,
        flags: [], senses: [newSense()] })}><Plus size={18}/> 添加词条</button>
    </div>
    <div className="book-tools">
      <button className="button compact primary" onClick={plan}>{planned?'查看今日计划':'设为每日学习词书'}</button>
      <a className="text-link" href={'#/stats/'+encodeURIComponent(book.id)}>查看掌握度 →</a>
    </div>
    {sessions.map(s=><button className="resume-line" key={s.id} onClick={()=>start(s)}><Bookmark size={16}/>继续{s.mode==='book'?'上次阅读':s.purpose==='daily'?'每日新词':'自由练习'}<span>{s.position+1} / {s.items.length} →</span></button>)}
    <section className="panel scope-panel">
      <div className="section-head"><div><h2><Filter size={19}/> 学习范围</h2><p>已选择 {numberLabel(words)} 个词 · {numberLabel(senses)} 个义项</p></div>
        {(scope.unit || scope.letter || scope.search) && <button className="text-link" onClick={() => { setScope(emptyScope(book.id)); setPage(0) }}>清除筛选</button>}</div>
      <div className="filter-grid">
        <Select label="章节" value={scope.unit} change={(unit) => { setScope({ ...scope, unit }); setPage(0) }}>
          <option value="">全部章节</option>
          {units.length > 0 && <optgroup label="单元">{units.map((unit) => <option key={unit} value={unit}>{unit} 全部</option>)}</optgroup>}
          <optgroup label="小节">{chapters.filter((item) => !units.includes(item)).map((chapter) => <option key={chapter} value={chapter}>
            {book.id === textbookBId ? chapter.replace(/^(U\d+)L([12])$/, '$1 · Lesson $2').replace(/^(U\d+)T([ABC])$/, '$1 · Text $2') : chapter}
          </option>)}</optgroup>
        </Select>
        <Select label="首字母" value={scope.letter} change={(letter) => { setScope({ ...scope, letter }); setPage(0) }}>
          <option value="">全部字母</option>{Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ#').map((letter) => <option key={letter}>{letter}</option>)}
        </Select>
        <label className="control"><span>搜索</span><span className="search-input"><Search size={17}/><input type="search" value={scope.search}
          placeholder="英文词或中文释义" onChange={(event) => { setScope({ ...scope, search: event.target.value }); setPage(0) }}/></span></label>
      </div>
      <div className="scope-footer">
        {extras && <label className="check"><input type="checkbox" checked={includeSupplements} onChange={(event) => setIncludeSupplements(event.target.checked)}/> 加入补充义项</label>}
        {examples && <Select label="卡片正面" value={cardStyle} change={(value) => setCardStyle(value === 'example' ? value : 'word')}>
          <option value="word">只看单词</option><option value="example">例句提示</option>
        </Select>}
        <div className="actions"><button className="button secondary" disabled={!words} onClick={() => start(startCards(book, scope, cardStyle, includeSupplements))}><WalletCards size={18}/> 记忆卡片</button>
          <button className="button primary" disabled={!words} onClick={() => start(startReading(book, scope, includeSupplements))}><BookOpenText size={18}/> 书本学习</button></div>
      </div>
    </section>
    <section className="panel entry-panel">
      <div className="section-head"><div><h2>词条</h2><p>{numberLabel(shown.length)} 条记录，点单词查看详情。</p></div>
        <label className="check"><input type="checkbox" checked={flaggedOnly} onChange={(event) => { setFlaggedOnly(event.target.checked); setPage(0) }}/> 只看待核对</label></div>
      {(marked.length > 0 || markedOnly) && <button className="mark-filter" aria-pressed={markedOnly} onClick={() => { setMarkedOnly(!markedOnly); setPage(0) }}>
        <Bookmark size={15}/>{markedOnly ? '显示全部词条' : '只看书签和批注'} · {marked.length}</button>}
      {visible.length ? <div className="entry-list">{visible.map((entry) => <article className="entry-row" key={entry.id}>
        <div className="entry-preview">
          <button className="entry-heading" aria-label={'查看 '+entry.word+' 详情'} onClick={() => setDetail(entry)}>
            <Word text={entry.word} as="strong" min={14}/>
            {entry.senses[0]?.ipa && <span>/{entry.senses[0].ipa}/</span>}
          </button>
          <Listen text={entry.word} label={'朗读 '+entry.word}/>
        </div>
        <div className="entry-meaning">{entry.senses.filter((sense) => sense.origin === 'book').map((sense) => sense.zh || sense.en).filter(Boolean).join(' / ') || '待补充释义'}
          {entry.mark && (entry.mark.star || entry.mark.color || entry.mark.note) && <div className={'margin-note '+entry.mark.color}>
            {entry.mark.star && <Bookmark size={14} fill="currentColor"/>}{entry.mark.note || '已标记'}</div>}
          {includeSupplements && entry.senses.filter(s => s.origin === 'supplement').map(s =>
            <div className="extra-meaning" key={s.id}><span>补充</span> {s.zh || s.en}</div>)}</div>
        <div className="entry-meta">{entry.flags.length > 0 && <span className="chip chip-amber" title={entry.flags.join('、')}>待核对</span>}
          <span className="chip chip-muted">{chapterLabel(entry.chapter)}</span>
          <button className="icon-button" aria-label={`编辑 ${entry.word}`} title="编辑词条" onClick={() => edit(book.id, entry)}><Pencil size={17}/></button>
        </div>
      </article>)}</div> : <Empty title="这个范围没有词条" text="试试放宽筛选条件，或添加词条。"/>}
      {totalPages > 1 && <div className="pagination"><button className="button secondary compact" disabled={!visiblePage} onClick={() => setPage(visiblePage - 1)}>上一页</button>
        <span>{visiblePage + 1} / {totalPages}</span>
        <button className="button secondary compact" disabled={visiblePage >= totalPages - 1} onClick={() => setPage(visiblePage + 1)}>下一页</button></div>}
    </section>
    {(book.id===cet4Id || book.id===cet6Id) && <CetCredits/>}
    {book.id===textbookBId && <p className="source-line">B 版教材按课次编排，同一词在不同课次保留各自的释义和例句。
      <a href="./CET-EXAMPLES.txt" target="_blank" rel="noreferrer">例句来源</a>
    </p>}
    {detail && <Dialog title="词条详情" onClose={() => setDetail(undefined)}>
      <div className="dialog-body sample-page">
        <EntryPreview entry={detail} mnemonics={mnemonics}/>
      </div>
    </Dialog>}
  </>
}
