import { GlassButton, GlassLink } from './GlassControls.tsx'
import { NavLens } from './NavLens.tsx'
import { SegmentedControl, SegmentedControlItem } from '@ui-sdk/react/segmented-control'
import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronRight, Headphones, PencilLine, Play, RotateCcw, Volume2, WalletCards, Languages, WholeWord, Timer, TextCursorInput, Split } from 'lucide-react'
import { Dialog, Empty, Listen, lookupTrack, Select } from './ui.tsx'
import { playPronunciation } from './audioCache.ts'
import { OpenLookup, StarButton } from './WordActions.tsx'
import { quizPurposes, randomOrder, ratingLabels, resolveItem, sharedPurposes, unfinishedSessions, wordKey, type Entry, type Data, type Session } from './model.ts'
import { collectWords, writingRating, exercise, exerciseLabels, type Pool, type Exercise, type PracticeRow } from './practice.ts'
import { choiceQuestion, clozePrompt, isChoice, rapidSeconds, spellingCue, taskMeaning } from './quiz.ts'
import { ChoiceQuiz, QuizHeader, type QuizProps } from './ChoiceQuiz.tsx'
import { levels } from './learning.ts'

const icons = {starred:WalletCards, mistakes:WalletCards, spelling:PencilLine, dictation:Headphones,
  enZh:Languages, zhEn:WholeWord, cloze:TextCursorInput, confusable:Split, rapid:Timer}
const sources = {starred:'生词本',mistakes:'错词本',recent:'近七天',all:'全部词'}
const hints = {
  starred:'收藏的词会按词书分别保留。',
  mistakes:'收录所有错词，优先练习上次答错的义项。',
  recent:'今天和前六天答错过的词，错误次数按全部历史统计。',
  all:'按词书和关键词选词，再选择练习方式。',
}

export function Practice({data,start,initial}:{data:Data; start:(s:Session)=>void; initial:string}) {
  const pool:Pool=initial==='starred'||initial==='mistakes'||initial==='recent'?initial:'all'
  const [source,setSource]=useState<Pool>(pool)
  const [book,setBook]=useState(data.books.find(b=>initial===encodeURIComponent(b.id))?.id ?? '')
  const [query,setQuery]=useState('')
  const [random,setRandom]=useState(pool!=='mistakes' && pool!=='recent')
  const [sortRisk,setSortRisk]=useState(false)
  const [limit,setLimit]=useState('20')
  const [visible,setVisible]=useState(30)
  const [player,setPlayer]=useState<PracticeRow[]>()
  const [pending,setPending]=useState<Session>()
  const [message,setMessage]=useState('')
  const open=useContext(OpenLookup)
  const lists=useMemo(()=>collectWords(data,new Date(),book),[data,book])
  const key=wordKey(query)
  const mistakes=source==='mistakes' || source==='recent'
  const rows=useMemo(()=>{
    const subset=lists[source].filter(row=>!key || row.key.includes(key) || wordKey(row.meaning).includes(key))
    if (mistakes && sortRisk) subset.sort((a,b)=>a.level-b.level || b.misses-a.misses)
    return subset
  },[lists,source,key,sortRisk,mistakes])
  const existing=unfinishedSessions(data).filter(s=>sharedPurposes.some(mode=>s.purpose===mode))
  const resume=existing.find(s=>s.purpose===initial) ?? existing[0]
  const resumeButton=(s:Session)=><button className="resume-line" key={s.id} onClick={()=>start(s)}>
    继续{s.title}<span>{s.position+1} / {s.items.length} →</span>
  </button>
  const n=Math.min(rows.length,Number(limit))
  function begin(mode:Exercise) {
    const next=exercise(rows,mode,random,n)
    if (!next.items.length) {
      setMessage(mode==='cloze'?'这个范围没有含完整词头的英文例句，请换一组词或补充例句。':
        mode==='confusable'?'没有找到拼写相近且释义不同的词，请扩大范围或更换词书。':
        mode==='spelling'?'这些词还没有释义，请补充释义后再练习。':'选择题需要同一本书中至少两个中文释义不同的单词。')
    } else if (existing.some(s=>s.purpose===mode)) setPending(next)
    else start(next)
  }
  const modes:Exercise[]=['spelling','dictation',...quizPurposes]
  const cards=mistakes || source==='starred'
  if (cards) modes.unshift(mistakes?'mistakes':'starred')
  const main=cards ? modes[0] : modes.find(mode=>mode===initial) ?? 'spelling'
  const reset=()=>{setMessage('');setVisible(30)}
  return <>
    <div className="page-heading practice-heading"><div><p className="context-label"><a href="#/books">我的词书</a> / {source==='all'?'全部词':'专项练习'}</p>
      <h1>{source==='all'?'专项练习':source==='recent'?'最近七天错词':sources[source]}</h1></div>
      <Select bookPicker label="练习词书" value={book} change={v=>{setBook(v);reset()}}>
        <option value="">全部词书</option>{data.books.map(b=><option key={b.id} value={b.id}>{b.title}</option>)}
      </Select></div>
    {resume && resumeButton(resume)}
    {existing.length>1 && <details className="other-exercises">
      <summary>其他未完成练习 · {existing.length-1}</summary>
      {existing.filter(s=>s!==resume).map(resumeButton)}
    </details>}
    <section className="panel practice-panel">
      <SegmentedControl<Pool> className="practice-tabs" aria-label="练习范围" value={source} loop onValueChange={id=>{
        if (!id || id===source) return
        setSource(id)
        reset()
        setQuery('')
        setRandom(id!=='mistakes' && id!=='recent')
      }}>
        <NavLens active={source} surface="hybrid"/>
        {(['starred','mistakes','recent','all'] as const).map(id=>
          <SegmentedControlItem key={id} value={id} aria-label={sources[id]+'，'+lists[id].length+' 词'}>
            <span>{sources[id]}</span><b>{lists[id].length}</b>
          </SegmentedControlItem>)}
      </SegmentedControl>
      <p className="quiet">{hints[source]}</p>
      {!lists[source].length ? <Empty title={source==='starred'?'还没有生词':source==='recent'?'近七天没有错词':mistakes?'还没有错词':'还没有词条'}
        text={source==='starred'?'在卡片背面或阅读时点书签，也可以在全站查词中收藏。':source==='recent'?'想复习更早的错词，可以查看错词本。':'选择词书开始学习后再来看看。'}
        action={source==='starred'?<GlassButton className="button secondary" onClick={()=>open('')}>全站查词</GlassButton>:
          source==='recent'?<GlassButton className="button secondary" onClick={()=>setSource('mistakes')}>查看错词本</GlassButton>:
          <GlassLink className="button secondary" href="#/books">选择词书</GlassLink>}/> :
      <>
        <div className={'practice-filters'+(mistakes?'':' short')}>
          <label className="control"><span>筛选词条</span><input type="search" placeholder="单词或释义" value={query} onChange={e=>{setQuery(e.target.value);reset()}}/></label>
          <Select label="每轮词数" value={limit} change={setLimit}>{[10,20,30,50].map(i=><option key={i}>{i}</option>)}</Select>
          {mistakes && <Select label="错词排序" value={sortRisk?'level':'count'} change={v=>setSortRisk(v==='level')}>
            <option value="count">错得多优先</option><option value="level">掌握度低优先</option>
          </Select>}
          <label className="check"><input type="checkbox" checked={random} onChange={e=>setRandom(e.target.checked)}/>乱序</label>
        </div>
        <div className={'practice-actions'+(cards?' with-cards':'')} role="group" aria-label="练习方式">
          {modes.map(mode=>{
            const Icon=icons[mode]
            return <GlassButton key={mode} disabled={!n} className={'button '+(main===mode?'primary':'secondary')} onClick={()=>begin(mode)}>
              <Icon size={16}/>{mode==='starred'||mode==='mistakes'?'卡片':exerciseLabels[mode]}</GlassButton>
          })}
          <GlassButton className="button secondary" disabled={!n} onClick={()=>setPlayer((random?randomOrder(rows):rows).slice(0,n))}><Play size={16}/>连播</GlassButton>
        </div>
        {message && <p className="inline-error" role="status">{message}</p>}
        <p className="quiet">本轮最多 {n} 词，自动跳过不适用的词条。限时回忆每题 {rapidSeconds} 秒。确认评分后更新复习计划，连播不计分。</p>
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

export function Quiz(props:QuizProps) {
  const {session,data}=props
  const item=session.items[session.position]
  const book=data.books.find(b=>b.id===item.target.bookId)!
  const {entries,word}=resolveItem(book,item)
  const mode=session.purpose
  const question=useMemo(()=>isChoice(mode) ? choiceQuestion(book,entries,item.senseId,mode,session.id+'-'+session.position) : undefined,
    [book,session,item])
  if (question && isChoice(mode)) return <ChoiceQuiz {...props} mode={mode} question={question} entries={entries}/>
  // An edit can remove an example or the only distractor in a paused round.
  return <Writing {...props} entries={entries} word={word} bookId={book.id}/>
}

export function Writing({data,session,entries,word,bookId,rate,undo}:QuizProps & {entries:Entry[];word:string;bookId:string}) {
  const field=useRef<HTMLInputElement>(null)
  const [input,setInput]=useState('')
  const [checked,setChecked]=useState(false)
  const [retried,setRetried]=useState(false)
  const [useMeaning,setUseMeaning]=useState(false)
  const dictation=session.purpose==='dictation'
  const listening=dictation && !useMeaning
  const {error,replay}=usePlayback(word,listening && !checked,()=>{})
  const sense=session.items[session.position].senseId
  const cloze=session.purpose==='cloze'?clozePrompt(entries,sense):undefined
  const meanings=cloze?.meaning || taskMeaning(entries,sense)
  const cue=!listening && !checked ? spellingCue(data.books,word,meanings) : ''
  const rating=writingRating(input,word,retried)
  const last=session.position===session.items.length-1
  return <section className="writing panel">
    <QuizHeader session={session}/>
    <h1>{listening?'听音写词':cloze?'例句填空':'看释义拼写'}</h1>
    {cloze && <p className="cloze-line" lang="en">{checked?cloze.example.en:cloze.prompt}</p>}
    {cloze && checked && <p className="quiet">{cloze.example.zh}</p>}
    {!cloze && !dictation && session.purpose!=='spelling' && <p className="quiet">词条已更新，本题改为看释义拼写。</p>}
    {listening && !checked ? <>
      <GlassButton className="button secondary" onClick={replay}><Volume2 size={18}/>再听一次</GlassButton>
      {error && <p className="inline-error" role="alert">{error}
        <button className="text-link" onClick={()=>setUseMeaning(true)}>本题改看释义</button></p>}
    </>:<p className="writing-meaning">{meanings || '暂无释义'}</p>}
    {cue && <p className="quiz-cue">{cue}</p>}
    <form onSubmit={e=>{e.preventDefault();if (!checked) {setChecked(true);field.current?.blur()} else rate(rating)}}>
      <label className="control"><span>英文单词或短语</span><input ref={field} autoFocus autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
        value={input} readOnly={checked} onChange={e=>setInput(e.target.value)} enterKeyHint="done" placeholder="输入后按回车核对"/></label>
      {checked && <div className="writing-answer" role="status"><b>{rating==='again'?'正确拼写':wordKey(input)!==wordKey(word)?'拼写正确，以下是词书中的另一种写法':'拼写正确'}</b>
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
