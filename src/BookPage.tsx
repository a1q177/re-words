import { GlassButton } from './GlassControls.tsx'
import { SessionChoice } from './SessionChoice.tsx'
import { CoverEditor } from './CoverEditor.tsx'
import { OpenLookup } from './WordActions.tsx'
import { useContext, useEffect, useMemo, useState } from 'react'
import { BookOpenText, Bookmark, Filter, Pencil, Plus, Search, WalletCards } from 'lucide-react'
import { emptyScope, entryIndex, filterEntries, groupEntries, isMarked, makeId, newSense, sessionKey, startCards, startReading, studyOrder, wordKey } from './model.ts'
import type { Book, BookCover, CardStyle, CetMode, Data, Entry, Session } from './model.ts'
import { cet4Id, cet6Id, collegeId, textbookBId } from './pack.ts'
import { CetCredits, Cover } from './College.tsx'
import { chapterLabel, Dialog, Empty, Listen, numberLabel, Select, EntryPreview } from './ui.tsx'
import { Word } from './Word.tsx'
import { recall, remember } from './preferences.ts'
import { cetGroups, cetLabels } from './cetTransition.ts'
import fourUrl from './cet4.json?url'
import './cet-transition.css'

let fourHeadwords:ReadonlySet<string> | undefined
function CetSelection({data,book,mode,change}: {
  data:Data; book:Book; mode?:CetMode; change:(mode?:CetMode, words?:string[])=>void
}) {
  const four = data.books.find(b=>b.id===cet4Id)
  const [dictionary,setDictionary] = useState(fourHeadwords)
  const [failed,setFailed] = useState(false)
  const [attempt,retry] = useState(0)
  useEffect(()=>{
    if (dictionary) return
    // Compare against the bundled list without installing it or loading
    // examples. Personal additions to CET-4 must not redefine the overlap.
    const request = new AbortController()
    setFailed(false)
    fetch(fourUrl,{signal:request.signal}).then(response=>{
      if (!response.ok) throw new Error()
      return response.json()
    }).then((rows:string[][])=>{
      if (!rows.length) throw new Error()
      fourHeadwords = new Set(rows.map(([word])=>wordKey(word)))
      setDictionary(fourHeadwords)
    }).catch(()=>{ if (!request.signal.aborted) setFailed(true) })
    return ()=>request.abort()
  },[dictionary,attempt])
  const groups = useMemo(()=>dictionary && cetGroups(book,four,dictionary,data.events,new Date()),[book,four,dictionary,data.events])
  if (!groups) return <p className="hint" role="status">{failed ? <>四级对照词表暂不可用。
    <button className="text-link" onClick={()=>retry(n=>n+1)}>重试</button></> : '正在读取四级对照词表…'}</p>
  const skipped = entryIndex(book).words.size - groups.unmastered.length
  const help = {
    extra:'四级词表以外的词头。两本书分别计分。',
    unmastered:skipped ? '已排除四级中掌握的 '+numberLabel(skipped)+' 个重合词。' : '四级还没有已掌握的重合词，保留全部词汇。',
    weak:'两本书都收录，且在任一本中为「陌生」或「模糊」的词。',
  }
  return <div className="cet-selection">
    <Select label="四六级衔接" value={mode ?? ''} change={value=>{
      const selected = value as CetMode | ''
      if (selected) change(selected,groups[selected])
      else change()
    }}>
      <option value="">全部六级词汇</option>
      {(Object.keys(cetLabels) as CetMode[]).map(id=><option key={id} value={id}>
        {cetLabels[id]} · {numberLabel(groups[id].length)}
      </option>)}
    </Select>
    <p className="hint" aria-live="polite">{mode ? help[mode] : '按四级掌握度筛选，两本书分别计分。'}</p>
  </div>
}

export function BookPage({ data, book, mnemonics, start, edit, sessions, planned, plan, setCover }: { data:Data; setCover:(cover:BookCover)=>void; book: Book; mnemonics: boolean; start: (session: Session) => void; edit: (bookId: string, entry: Entry) => void; sessions: Session[]; planned:boolean; plan:()=>void }) {
  const lookup = useContext(OpenLookup)
  const [pending, setPending] = useState<{previous: Session; next: Session}>()
  function begin(next: Session) {
    const previous = sessions.find(s=>sessionKey(s)===sessionKey(next))
    if (previous) setPending({ previous, next })
    else start(next)
  }
  const [coverOpen, setCoverOpen] = useState(false)
  const [detail, setDetail] = useState<Entry>()
  const [scope, setScope] = useState(() => emptyScope(book.id))
  const [includeSupplements, setIncludeSupplements] = useState(book.id === collegeId)
  const [cardStyle, setCardStyle] = useState<CardStyle>('word')
  const [shuffle, setShuffle] = useState(() => recall('free-shuffle') === 'yes')
  const [flaggedOnly, setFlaggedOnly] = useState(false)
  const [page, setPage] = useState(0)
  const chapters = useMemo(() => [...new Set(book.entries.map((entry) => chapterLabel(entry.chapter)))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })), [book.entries])
  const units = [...new Set(chapters.flatMap((chapter) => chapter.match(/^U\d+/)?.[0] ?? []))]
  const matched = useMemo(() => filterEntries(book, scope), [book, scope])
  const words = useMemo(() => groupEntries(matched).length, [matched])
  const senses = matched.reduce((count, entry) => count + entry.senses.filter((sense) => includeSupplements || sense.origin === 'book').length, 0)
  const marked = matched.filter(isMarked).length
  const shown = flaggedOnly ? matched.filter(entry => entry.flags.length) : matched
  const totalPages = Math.max(1, Math.ceil(shown.length / 25))
  const visiblePage = Math.min(page, totalPages - 1)
  const visible = shown.slice(visiblePage * 25, (visiblePage + 1) * 25)
  const extras = useMemo(()=>book.entries.some(e=>e.senses.some(s=>s.origin==='supplement')),[book])
  const examples = useMemo(()=>book.entries.some(e=>e.senses.some(s=>s.examples.length)),[book])
  useEffect(() => { remember('last-book', book.id) }, [book.id])
  return <>
    <div className="page-heading book-heading"><div><p className="context-label"><a href="#/books">我的词书</a> / 词书详情</p><h1>{book.title}</h1>
      <p className="page-intro">选择范围学习，或用本书做<a className="text-link" href={'#/practice/'+encodeURIComponent(book.id)}>专项练习 →</a></p></div>
      <GlassButton className="button secondary" onClick={() => edit(book.id, { id: makeId(), word: '', chapter: scope.unit === '未分组' ? '' : scope.unit,
        flags: [], senses: [newSense()] })}><Plus size={18}/> 添加词条</GlassButton>
    </div>
    {pending && <SessionChoice {...pending} start={start} close={()=>setPending(undefined)}/>}
    {coverOpen && <CoverEditor book={book} close={()=>setCoverOpen(false)} save={cover=>{setCover(cover);setCoverOpen(false)}}/>}
    <div className="book-tools">
      <button className="text-link edit-cover" onClick={()=>setCoverOpen(true)}><Cover id={book.id} cover={book.cover}/>自定义封面</button>
      <GlassButton className="button compact primary" onClick={plan}>{planned?'查看今日计划':'设为每日学习词书'}</GlassButton>
      <a className="text-link" href={'#/stats/'+encodeURIComponent(book.id)}>查看掌握度 →</a>
    </div>
    {sessions.map(s=><button className="resume-line" key={s.id} onClick={()=>start(s)}><Bookmark size={16}/>继续{s.mode==='book'?'上次阅读':s.purpose==='daily'?'每日新词':'自由练习'}{s.scope?.cetMode && ' · '+cetLabels[s.scope.cetMode]}{s.shuffled && ' · 乱序'}<span>{s.position+1} / {s.items.length} →</span></button>)}
    <section className="panel scope-panel">
      <div className="section-head"><div><h2><Filter size={19}/> 学习范围</h2><p>已选择 {numberLabel(words)} 个词 · {numberLabel(senses)} 个义项</p></div>
        {(scope.unit || scope.letter || scope.search || scope.markedOnly || scope.cetMode) && <button className="text-link" onClick={() => { setScope(emptyScope(book.id)); setPage(0) }}>清除筛选</button>}</div>
      {book.id===cet6Id && <CetSelection data={data} book={book} mode={scope.cetMode}
        change={(cetMode,cetWords)=>{ setScope({...scope,cetMode,cetWords}); setPage(0) }}/>}
      <div className="filter-grid">
        <Select label="章节" value={scope.unit} change={(unit) => { setScope({ ...scope, unit }); setPage(0) }}>
          <option value="">全部章节</option>
          {units.length > 0 && <optgroup label="单元">{units.map((unit) => <option key={unit} value={unit}>{unit} 全部</option>)}</optgroup>}
          <optgroup label="小节">{chapters.filter(item=>!units.includes(item)).map(chapter=>{
            const name=book.id===textbookBId ? chapter.replace(/^(U\d+)L([12])$/, '$1 · Lesson $2').replace(/^(U\d+)T([ABC])$/, '$1 · Text $2') : chapter
            return <option key={chapter} value={chapter} data-search={name===chapter?undefined:name+' '+chapter}>{name}</option>
          })}</optgroup>
        </Select>
        <Select label="首字母" value={scope.letter} change={(letter) => { setScope({ ...scope, letter }); setPage(0) }}>
          <option value="">全部字母</option>{Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ#').map((letter) => <option key={letter}>{letter}</option>)}
        </Select>
        <div className="control book-filter"><span><label htmlFor="book-filter">本书筛选</label>
          <button className="text-link" onClick={()=>lookup(scope.search)}>全站查词 →</button></span><span className="search-input"><Search size={17}/><input id="book-filter" type="search" value={scope.search}
          placeholder="英文词或中文释义" onChange={(event) => { setScope({ ...scope, search: event.target.value }); setPage(0) }}/></span></div>
      </div>
      <div className="scope-footer">
        <label className="check"><input type="checkbox" checked={shuffle} onChange={event => {
          setShuffle(event.target.checked)
          remember('free-shuffle', event.target.checked ? 'yes' : 'no')
        }}/> 乱序背</label>
        {(marked > 0 || scope.markedOnly) && <label className="check"><input type="checkbox" checked={!!scope.markedOnly}
          onChange={e=>{ setScope({...scope,markedOnly:e.target.checked}); setPage(0) }}/> 只学书签和批注 · {marked}</label>}
        {extras && <label className="check"><input type="checkbox" checked={includeSupplements} onChange={(event) => setIncludeSupplements(event.target.checked)}/> 加入补充义项</label>}
        {examples && <Select label="卡片正面" value={cardStyle} change={(value) => setCardStyle(value === 'example' ? value : 'word')}>
          <option value="word">只看单词</option><option value="example">例句提示</option>
        </Select>}
        <div className="actions"><GlassButton className="button secondary" disabled={!words} onClick={() => begin(studyOrder(startCards(book, scope, cardStyle, includeSupplements), shuffle))}><WalletCards size={18}/> 记忆卡片</GlassButton>
          <GlassButton className="button primary" disabled={!words} onClick={() => begin(studyOrder(startReading(book, scope, includeSupplements), shuffle))}><BookOpenText size={18}/> 书本学习</GlassButton></div>
      </div>
    </section>
    <section className="panel entry-panel">
      <div className="section-head"><div><h2>词条</h2><p>{numberLabel(shown.length)} 条记录，点单词查看详情。</p></div>
        <label className="check"><input type="checkbox" checked={flaggedOnly} onChange={(event) => { setFlaggedOnly(event.target.checked); setPage(0) }}/> 只看待核对</label></div>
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
      {totalPages > 1 && <div className="pagination"><GlassButton className="button secondary compact" disabled={!visiblePage} onClick={() => setPage(visiblePage - 1)}>上一页</GlassButton>
        <span>{visiblePage + 1} / {totalPages}</span>
        <GlassButton className="button secondary compact" disabled={visiblePage >= totalPages - 1} onClick={() => setPage(visiblePage + 1)}>下一页</GlassButton></div>}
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
