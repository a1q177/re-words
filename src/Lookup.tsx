import { GlassButton } from './GlassControls.tsx'
import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Bookmark, ChevronRight, ExternalLink, Globe, Search } from 'lucide-react'
import { catalog } from './College.tsx'
import { OpenLookup, ExampleText } from './WordActions.tsx'
import { recall, remember } from './preferences.ts'
import { wordKey } from './model.ts'
import type { Book, Entry } from './model.ts'
import { suggestions, basicMeaning, onlineBookId, isEnglishQuery, lookupEnglish, searchBooks, type Definition, type Hit } from './searchBooks.ts'
import { chapterLabel, Dialog, EntryPreview, numberLabel } from './ui.tsx'

type Save = (query:string, definitions:Definition[])=>void

function readRecent():string[] {
  try {
    const words=JSON.parse(recall('recent-lookup','[]'))
    return Array.isArray(words)?words.filter(w=>typeof w==='string').slice(0,8):[]
  } catch { return [] }
}

export function LookupButton({ word, disabled }: { word: string; disabled?: boolean }) {
  const open = useContext(OpenLookup)
  return <button type="button" className="icon-button" title="全站查词" aria-label={'全站查词 '+word}
    disabled={disabled} onClick={()=>open(word)}><Search size={17}/></button>
}

function Online({ query, save, saved, record }: { query:string; save:Save; saved:boolean; record:()=>void }) {
  const [result, setResult] = useState<Definition[] | 'loading' | 'error'>()
  const request = useRef<AbortController | null>(null)
  useEffect(()=>()=>request.current?.abort(), [])
  async function search() {
    record()
    const controller = new AbortController()
    request.current = controller
    setResult('loading')
    const timer = window.setTimeout(()=>controller.abort(), 8000)
    try { setResult(await lookupEnglish(query, controller.signal)) }
    catch { setResult('error') }
    finally { window.clearTimeout(timer) }
  }
  const english = isEnglishQuery(query)
  return <section className="lookup-online">
    <div className="actions">
      <strong><Globe size={15}/>联网查词</strong>
      {english && <button type="button" className="text-link" onClick={search} disabled={result==='loading'}>
        {result==='loading'?'查询中…':result==='error'?'重试英文释义':'查英文释义'}</button>}
      <a className="text-link" onClick={record} target="_blank" rel="noopener noreferrer"
        href={'https://dict.youdao.com/result?'+new URLSearchParams({lang:'en',word:query})}>有道中英互查<ExternalLink size={14}/></a>
    </div>
    <small>{english && '英文释义来自 Free Dictionary API。'}有道在新窗口打开。仅点选时发送查询词。</small>
    <div role="status">
      {result==='error' && <p>英文释义暂时无法加载，请检查网络或稍后再试。</p>}
      {Array.isArray(result) && (!result.length ? <p>在线词典未收录这个词，可试试有道。</p> :
        <div className="lookup-definitions">
          <b>{query}</b> · <a href="https://dictionaryapi.dev/" target="_blank" rel="noreferrer">Free Dictionary API</a>
          <div><button className="text-link" disabled={saved} onClick={()=>save(query,result)}><Bookmark size={15}/>{saved?'已加入生词本':'加入生词本'}</button></div>
          <ol lang="en">{result.map(({pos,text,example},i)=><li key={i}><i>{pos}</i> {text}{example && <blockquote><ExampleText text={example}/></blockquote>}</li>)}</ol>
        </div>)}
    </div>
  </section>
}

const templates = new Map<string, Promise<Book>>()
function loadTemplate(volume: typeof catalog[number]) {
  let pending = templates.get(volume.id)
  if (!pending) {
    pending = volume.load().catch(error=>{ templates.delete(volume.id); throw error })
    templates.set(volume.id, pending)
  }
  return pending
}

// Both the floating preview and the full dictionary use the same cached
// editions. A local copy takes precedence over an uninstalled template.
export function useLookupSources(books: Book[], started: boolean) {
  const [extra,setExtra] = useState<Book[]>([])
  const [failed,setFailed] = useState<string[]>([])
  const [attempt,setAttempt] = useState(0)
  const missing = useMemo(()=>catalog.filter(v=>!books.some(b=>b.id===v.id)),[books])
  useEffect(()=>{
    if (!started) return
    let active = true
    setFailed([])
    for (const v of missing) {
      loadTemplate(v).then(book=>{
        if (active) setExtra(prev=>prev.some(b=>b.id===book.id) ? prev : [...prev,book])
      }).catch(()=>{ if (active) setFailed(prev=>[...prev,v.name]) })
    }
    return ()=>{ active=false }
  },[started,missing,attempt])
  const sources = useMemo(()=>[...books,...missing.flatMap(v=>extra.find(b=>b.id===v.id) ?? [])],[books,extra,missing])
  const loading = sources.length+failed.length < books.length+missing.length
  return {sources,loading,failed,retry:()=>setAttempt(n=>n+1)}
}

export function Lookup({ initial, initialHit, books, mnemonics, bookmark, save, close }: {
  initial:string; initialHit?:Hit; save:Save; books:Book[]; bookmark:(book:Book,entry:Entry)=>void; mnemonics:boolean; close:()=>void
}) {
  const [recent,setRecent] = useState(readRecent)
  const [input,setInput] = useState(initial)
  const query = input.trim()
  const [limit,setLimit] = useState(20)
  const [selected,setSelected] = useState<Hit | undefined>(initialHit)
  const field = useRef<HTMLInputElement>(null)
  const {sources,loading,failed,retry} = useLookupSources(books,!!query)
  useEffect(()=>{
    if (!initial) field.current?.focus()
  },[initial])
  const hits = useMemo(()=>searchBooks(sources,query),[sources,query])
  const alternatives = useMemo(()=>suggestions(sources,query),[sources,query])
  const basic = basicMeaning(query)
  const saved = books.find(b=>b.id===onlineBookId)?.entries.some(e=>e.mark?.star && wordKey(e.word)===wordKey(query))
  const installed = selected && books.find(b=>b.id===selected.book.id)
  const detail = installed?.entries.find(entry=>entry.id===selected?.entry.id) ?? selected?.entry
  function change(text: string) { setInput(text); setLimit(20) }
  function record(text=query) {
    if (!text) return
    const next=[text,...recent.filter(w=>wordKey(w)!==wordKey(text))].slice(0,8)
    setRecent(next)
    remember('recent-lookup',JSON.stringify(next))
  }
  useEffect(()=>{ if(initialHit)record(initialHit.entry.word) },[initialHit])
  function follow(text:string) {
    setSelected(undefined)
    change(text)
    record(text)
    field.current?.closest('dialog')?.scrollTo(0,0)
  }
  return <OpenLookup value={follow}>
  <Dialog className="lookup-dialog" title="全站查词" onClose={()=>{if(query && !selected)record();close()}}>
    <div className="dialog-body lookup">
      <form className="control" role="search" onSubmit={e=>{e.preventDefault();record();field.current?.blur()}}>
        <span className="search-input"><Search size={18}/><input ref={field} type="search" value={input} maxLength={200}
          aria-label="全站查词" placeholder="英文单词、短语或中英文释义" spellCheck={false} autoCapitalize="none"
          autoComplete="off" enterKeyHint="search" onChange={e=>change(e.target.value)}/></span>
      </form>
      {!query ? <div className="lookup-start">
        <strong>站内搜索</strong>
        <p>在本机匹配我的词书和全部内置词书，未加入的也能查。首次加载内置词书可能需要网络。</p>
        {recent.length>0 && <div className="lookup-recent">最近查询 · 仅本机<button className="text-link" onClick={()=>{setRecent([]);remember('recent-lookup','[]')}}>清空记录</button></div>}
        <div className="actions">{(recent.length?recent:['retain','turn out','记住']).map(word=>
          <GlassButton className="button compact secondary" key={word} onClick={()=>follow(word)}>{word}</GlassButton>)}</div>
        <strong><Globe size={15}/>联网查词</strong>
        <p>输入后可另选英文释义或有道中英互查。站内搜索不会把查询词发给在线词典。</p>
      </div> : <>
        {alternatives.length>0 && <div className="actions lookup-suggestions">试试原形或相近词
          {alternatives.map(word=><button key={word} className="text-link" onClick={()=>follow(word)}>{word}{basicMeaning(word) && ' · '+basicMeaning(word)}</button>)}</div>}
        {basic && !hits.some(h=>wordKey(h.entry.word)===wordKey(query)) && <div className="lookup-suggestions">基础释义 · {query}　{basic}</div>}
        <Online key={query} query={query} save={save} saved={!!saved} record={()=>record()}/>
        <div className="lookup-summary" role="status">站内 · {sources.length} 本词书 · {numberLabel(hits.length)} 条
          {loading && ' · 加载中…'}</div>
        {!!failed.length && <div className="lookup-warning" role="alert">{failed.join('、')} 未加载，结果可能不全。
          <button className="text-link" onClick={retry}>重试</button></div>}
        {!hits.length && !loading && <p>已加载的词书中没有匹配项。试试原形、简短释义或联网查词。</p>}
        {hits.slice(0,limit).map(hit=><button key={JSON.stringify([hit.book.id,hit.entry.id])} className="lookup-row" onClick={()=>{record(hit.entry.word);setSelected(hit)}}>
          <span>{hit.entry.mark?.star && <Bookmark size={14} fill="currentColor" aria-label="书签"/>} <b lang="en">{hit.entry.word}</b> {hit.meaning || '待补充释义'}
            <small>{books.includes(hit.book)?'我的词书':'内置'} · {hit.book.title} · {chapterLabel(hit.entry.chapter)}</small>
          </span><ChevronRight size={17}/>
        </button>)}
        {limit<hits.length && <button className="text-link lookup-more" onClick={()=>setLimit(limit+20)}>查看更多</button>}
      </>}
    </div>
  </Dialog>
    {selected && detail && <Dialog title={selected.book.title} onClose={()=>setSelected(undefined)}>
      <div className="dialog-body sample-page">{selected.book.id===onlineBookId && <p className="quiet">英文释义来自 Free Dictionary API</p>}<EntryPreview entry={detail} mnemonics={mnemonics}/></div>
      <div className="dialog-actions lookup-detail-actions">
        <GlassButton className="button secondary" onClick={()=>setSelected(undefined)}>返回结果</GlassButton>
        <GlassButton className="button primary" aria-pressed={!!detail.mark?.star} onClick={()=>bookmark(selected.book,detail)}>
          <Bookmark size={16} fill={detail.mark?.star?'currentColor':'none'}/>
          {!installed?'加入词书并加书签':detail.mark?.star?'取消书签':'添加书签'}
        </GlassButton>
      </div>
    </Dialog>}
  </OpenLookup>
}
