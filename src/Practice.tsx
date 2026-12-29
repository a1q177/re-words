import { GlassButton, GlassLink } from './GlassControls.tsx'
import { NavLens } from './NavLens.tsx'
import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Bookmark, ChevronRight, Headphones, ListRestart, PencilLine, Play, RotateCcw, Volume2, WalletCards } from 'lucide-react'
import { Dialog, Empty, Listen, lookupTrack, Select } from './ui.tsx'
import { playPronunciation } from './audioCache.ts'
import { OpenLookup, StarButton } from './WordActions.tsx'
import { randomOrder, ratingLabels, sharedPurposes, unfinishedSessions, wordKey, type Data, type Entry, type Rating, type Session } from './model.ts'
import { collectWords, writingRating, exercise, exerciseLabels, type Pool, type Exercise, type PracticeRow } from './practice.ts'
import { levels } from './learning.ts'

const modes = sharedPurposes
const icons = {starred:Bookmark,mistakes:ListRestart,spelling:PencilLine,dictation:Headphones}
export function PracticeLinks() {
  return <nav className="practice-links" aria-label="专项练习">
    {modes.map(key=>{
      const Icon=icons[key]
      return <a key={key} href={'#/practice/'+key}><Icon size={18}/>{exerciseLabels[key]}</a>
    })}
  </nav>
}

export function Practice({data,start,initial}:{data:Data; start:(s:Session)=>void; initial:string}) {
  const pool:Pool=initial==='starred'||initial==='mistakes'?initial:'all'
  const [source,setSource]=useState<Pool>(pool)
  const [book,setBook]=useState(data.books.find(b=>initial===encodeURIComponent(b.id))?.id ?? '')
  const [query,setQuery]=useState('')
  const [random,setRandom]=useState(pool!=='mistakes')
  const [sortRisk,setSortRisk]=useState(false)
  const [limit,setLimit]=useState('20')
  const [visible,setVisible]=useState(30)
  const [player,setPlayer]=useState<PracticeRow[]>()
  const [pending,setPending]=useState<Session>()
  const open=useContext(OpenLookup)
  const lists=useMemo(()=>collectWords(data,new Date(),book),[data,book])
  const key=wordKey(query)
  const rows=useMemo(()=>{
    const subset=lists[source].filter(row=>!key || row.key.includes(key) || wordKey(row.meaning).includes(key))
    if (source==='mistakes' && sortRisk) subset.sort((a,b)=>a.level-b.level || b.misses-a.misses)
    return subset
  },[lists,source,key,sortRisk])
  const existing=unfinishedSessions(data).filter(s=>modes.some(mode=>s.purpose===mode))
  const n=Math.min(rows.length,Number(limit))
  function begin(mode:Exercise) {
    const next=exercise(rows,mode,random,n)
    if (existing.some(s=>s.purpose===mode)) setPending(next)
    else start(next)
  }
  const mainMode=initial==='dictation'?'dictation':'spelling'
  const nextMode=mainMode==='dictation'?'spelling':'dictation'
  const ordered:Exercise[]=source==='all'?[mainMode,nextMode]:[source,mainMode,nextMode]
  return <>
    <div className="page-heading practice-heading"><div><p className="context-label"><a href="#/books">我的词书</a> / 专项练习</p>
      <h1>{source==='all'?'拼写与听写':exerciseLabels[source]}</h1></div>
      <Select label="练习词书" value={book} change={v=>{setBook(v);setVisible(30)}}>
        <option value="">全部词书</option>{data.books.map(b=><option key={b.id} value={b.id}>{b.title}</option>)}
      </Select></div>
    {existing.map(s=><button className="resume-line" key={s.id} onClick={()=>start(s)}>继续{s.title}<span>{s.position+1} / {s.items.length} →</span></button>)}
    <section className="panel practice-panel">
      <div className="practice-tabs" role="group" aria-label="练习范围"><NavLens active={source}/>{(['starred','mistakes','all'] as const).map(id=>
        <button key={id} aria-pressed={source===id} onClick={()=>{setSource(id);setVisible(30);setQuery('');setRandom(id!=='mistakes')}}>
          {id==='all'?'全部词':exerciseLabels[id]}<b>{lists[id].length}</b>
        </button>)}</div>
      <p className="quiet">{source==='starred'?'汇总所有书签，同一单词在不同词书中分别保留。':source==='mistakes'?
        '收录曾经答错的词，优先练习上次答错的义项。':'根据释义拼写，或听发音写单词。可按词书和关键词筛选。'}</p>
      {!lists[source].length ? <Empty title={source==='starred'?'还没有生词':source==='mistakes'?'还没有错词':'还没有词条'}
        text={source==='starred'?'在卡片背面或阅读时点书签，也可以在全站查词中收藏。':'选择词书开始学习后再来看看。'}
        action={source==='starred'?<GlassButton className="button secondary" onClick={()=>open('')}>全站查词</GlassButton>:<GlassLink className="button secondary" href="#/books">选择词书</GlassLink>}/> :
      <>
        <div className="practice-filters">
          <label className="control"><span>筛选词条</span><input type="search" placeholder="单词或释义" value={query} onChange={e=>{setQuery(e.target.value);setVisible(30)}}/></label>
          <Select label="每轮词数" value={limit} change={setLimit}>{[10,20,30,50].map(i=><option key={i}>{i}</option>)}</Select>
          {source==='mistakes' && <Select label="错词排序" value={sortRisk?'level':'count'} change={v=>setSortRisk(v==='level')}>
            <option value="count">错得多优先</option><option value="level">掌握度低优先</option>
          </Select>}
          <label className="check"><input type="checkbox" checked={random} onChange={e=>setRandom(e.target.checked)}/>乱序</label>
        </div>
        <div className="actions practice-actions">
          {ordered.map((mode,i)=>{
            const Icon=mode===source?WalletCards:icons[mode]
            return <GlassButton key={mode} disabled={!n} className={'button '+(i?'secondary':'primary')} onClick={()=>begin(mode)}><Icon size={16}/>{mode===source?'卡片':exerciseLabels[mode]}</GlassButton>
          })}
          <GlassButton className="button secondary" disabled={!n} onClick={()=>setPlayer((random?randomOrder(rows):rows).slice(0,n))}><Play size={16}/>连播</GlassButton>
        </div>
        <p className="quiet">本轮 {n} 词 · 评分会更新复习计划，连播不计分。</p>
        <div className="practice-list">
          {!rows.length && <p>没有匹配的词，请调整筛选。</p>}
          {rows.slice(0,visible).map(row=><article key={row.book.id+':'+row.entries[0].id}>
            <Listen text={row.word} label={'朗读 '+row.word}/>
            <button className="practice-entry" onClick={()=>open(row.word)}><strong lang="en">{row.word}</strong>
              <small>{row.book.title} · {levels[row.level]}{row.misses>0 && ' · 错 '+row.misses+' 次'}</small>
              <span>{row.meaning}</span></button>
            <StarButton bookId={row.book.id} entry={row.entries.find(e=>e.mark?.star) ?? row.entries[0]}/>
          </article>)}
        </div>
        {rows.length>visible && <button className="text-link lookup-more" onClick={()=>setVisible(visible+30)}>查看更多</button>}
      </>}
    </section>
    {pending && <Dialog title="已有同类练习" onClose={()=>setPending(undefined)}>
      <div className="dialog-body"><p>新一轮将替换未完成的「{pending.title}」，原有评分会保留。</p></div>
      <div className="dialog-actions"><GlassButton className="button secondary" onClick={()=>start(existing.find(s=>s.purpose===pending.purpose)!)}>继续原练习</GlassButton>
        <GlassButton className="button primary" onClick={()=>start(pending)}>开始新一轮</GlassButton></div>
    </Dialog>}
    {player && <Player rows={player} close={()=>setPlayer(undefined)}/>}
  </>
}

function usePlayback(word:string, playing:boolean, ended:()=>void) {
  const [error,setError]=useState('')
  const [retry,setRetry]=useState(0)
  const done=useRef(ended)
  done.current=ended
  useEffect(()=>{
    if (!playing) return
    const controller=new AbortController()
    setError('')
    playPronunciation(word,{signal:controller.signal,start:()=>{},end:message=>{
      if (message) setError(message)
      else done.current()
    }},lookupTrack(word))
    return ()=>controller.abort()
  },[word,playing,retry])
  return {error,replay:()=>setRetry(x=>x+1)}
}

function Player({rows,close}:{rows:PracticeRow[];close:()=>void}) {
  const [index,setIndex]=useState(0)
  const [playing,setPlaying]=useState(true)
  const [delay,setDelay]=useState('2')
  const [ended,setEnded]=useState(false)
  const row=rows[index]
  const {error,replay}=usePlayback(row.word,playing && !ended,()=>setEnded(true))
  useEffect(()=>{
    if (!ended || !playing) return
    const timer=window.setTimeout(()=>{
      if (index+1===rows.length) setPlaying(false)
      else {setIndex(index+1);setEnded(false)}
    },Number(delay)*1000)
    return ()=>window.clearTimeout(timer)
  },[ended,playing,index,delay,rows.length])
  useEffect(()=>{
    const pause=()=>{if(document.hidden)setPlaying(false)}
    document.addEventListener('visibilitychange',pause)
    return ()=>document.removeEventListener('visibilitychange',pause)
  },[])
  function go(i:number) { setIndex(i);setEnded(false);setPlaying(true);replay() }
  return <Dialog title={'单词连播 · '+(index+1)+' / '+rows.length} onClose={close}>
    <div className="dialog-body practice-player"><h2 lang="en">{row.word}</h2><p>{row.meaning}</p>
      <div className="actions">
        <GlassButton className="button secondary" disabled={!index} onClick={()=>go(index-1)}>上一个</GlassButton>
        <GlassButton className="button primary" onClick={()=>playing&&!error?setPlaying(false):go(ended&&index+1===rows.length?0:index)}>
          {error?'重试':playing?'暂停':ended&&index+1===rows.length?'重新播放':'播放'}</GlassButton>
        <GlassButton className="button secondary" disabled={index+1===rows.length} onClick={()=>go(index+1)}>下一个</GlassButton>
      </div>
      {error && <p className="inline-error" role="alert">{error}</p>}
      <Select label="朗读后停留" value={delay} change={setDelay}>{[1,2,4,6].map(i=><option key={i} value={i}>{i} 秒</option>)}</Select>
      <small className="quiet">请保持页面在前台。发音使用设置中的语音偏好。</small>
    </div>
  </Dialog>
}

export function Writing({session,entries,word,bookId,rate,undo}:{session:Session; entries:Entry[];word:string;bookId:string;rate:(r:Rating)=>void;undo:()=>void}) {
  const field=useRef<HTMLInputElement>(null)
  const [input,setInput]=useState('')
  const [checked,setChecked]=useState(false)
  const [retried,setRetried]=useState(false)
  const [useMeaning,setUseMeaning]=useState(false)
  const dictation=session.purpose==='dictation'
  const listening=dictation && !useMeaning
  const {error,replay}=usePlayback(word,listening && !checked,()=>{})
  const sense=session.items[session.position].senseId
  const meanings=entries.flatMap(e=>e.senses).filter(s=>!sense || s.id===sense).map(s=>s.zh || s.en).join(' / ')
  const rating=writingRating(input,word,retried)
  const last=session.position===session.items.length-1
  return <section className="writing panel">
    <div className="section-head"><a href="#/practice" className="text-link"><ArrowLeft size={16}/>退出练习</a>
      <span>{session.position+1} / {session.items.length}</span></div>
    <div className="progress-track"><span style={{width:100*(session.position+1)/session.items.length+'%'}}/></div>
    <h1>{listening?'听音写词':'看释义拼写'}</h1>
    {listening && !checked ? <>
      <GlassButton className="button secondary" onClick={replay}><Volume2 size={18}/>再听一次</GlassButton>
      {error && <p className="inline-error" role="alert">{error}
        <button className="text-link" onClick={()=>setUseMeaning(true)}>本题改看释义</button></p>}
    </>:<p className="writing-meaning">{meanings || '暂无释义'}</p>}
    <form onSubmit={e=>{e.preventDefault();if (!checked) {setChecked(true);field.current?.blur()} else rate(rating)}}>
      <label className="control"><span>英文单词或短语</span><input ref={field} autoFocus autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
        value={input} readOnly={checked} onChange={e=>setInput(e.target.value)} enterKeyHint="done" placeholder="输入后按回车核对"/></label>
      {checked && <div className="writing-answer" role="status"><b>{rating==='again'?'正确拼写':'拼写正确'}</b>
        <div className="listen-row"><strong lang="en">{word}</strong><Listen text={word} label="朗读答案"/><StarButton bookId={bookId} entry={entries.find(e=>e.mark?.star) ?? entries[0]}/></div>
        <p>确认后记为「{ratingLabels[rating]}」。{rating==='again'?'看过答案后重填正确记为「待强化」。':''}</p>
      </div>}
      <div className="actions">
        {checked && <GlassButton type="button" className="button secondary" onClick={()=>{setRetried(true);setChecked(false);setInput('');field.current?.focus()}}>重填</GlassButton>}
        <GlassButton className="button primary" type="submit">{checked?(last?'完成练习':'记分并继续'):input.trim()?'核对拼写':'查看答案'}<ChevronRight size={16}/></GlassButton>
      </div>
    </form>
    {session.undo && <button className="text-link" onClick={undo}><RotateCcw size={14}/>撤销上一题</button>}
  </section>
}
