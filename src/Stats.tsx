import { useMemo, useRef, useState } from 'react'
import { ArrowRight, ChevronLeft, ChevronRight, Flame, Layers3 } from 'lucide-react'
import type { Data, Session } from './model.ts'
import { unfinishedSessions } from './model.ts'
import { useReviewClock } from './Curve.tsx'
import { bookProgress, calendar, dayKey, difficultSession, levels, planFor } from './learning.ts'
import { Empty, numberLabel, Select } from './ui.tsx'
import { readMinutes } from './studyTime.ts'

function Activity({data,now}: {data:Data; now:Date}) {
  const {days,streak} = useMemo(()=>calendar(data.events,now),[data.events,now])
  const [offset,setOffset] = useState(0)
  const month = new Date(now.getFullYear(),now.getMonth()+offset,1)
  const count = new Date(month.getFullYear(),month.getMonth()+1,0).getDate()
  const [selected,select] = useState('')
  const dates = Array.from({length:count},(_,i)=>dayKey(new Date(month.getFullYear(),month.getMonth(),i+1)))
  const today = dayKey(now)
  const day = dates.includes(selected)?selected:offset===0?today:dates.find(d=>days.has(d))??dates[0]
  return <section className="panel activity">
    <div className="section-head"><h2>学习日历</h2><span className="streak"><Flame size={16}/>连续 {streak} 天</span></div>
    <div className="month-step">
      <button className="icon-button" onClick={()=>setOffset(v=>v-1)} aria-label="上个月"><ChevronLeft size={17}/></button>
      <button className="text-link" onClick={()=>{setOffset(0);select(today)}} title="回到今天">{month.getFullYear()} 年 {month.getMonth()+1} 月</button>
      <button className="icon-button" onClick={()=>setOffset(v=>v+1)} disabled={!offset} aria-label="下个月"><ChevronRight size={17}/></button>
    </div>
    <div className="month-grid" key={dates[0]}>
      {[...'一二三四五六日'].map(w=><span key={w}>{w}</span>)}
      {dates.map((d,i)=>{
        const n = days.get(d) ?? 0
        return <button key={d} disabled={d>today} aria-pressed={d===day} aria-label={d+' 练习 '+n+' 次'} onClick={()=>select(d)}
          className={'heat-'+(n>=50?4:n>=20?3:n>=10?2:n?1:0)}
          style={i===0?{gridColumnStart:(month.getDay()+6)%7+1}:undefined}>{i+1}</button>
      })}
    </div>
    <p className="month-detail" aria-live="polite">{day===today?'今天':day.slice(5).replace('-',' 月 ')+' 日'} · 全部词书 {days.get(day)??0} 次练习</p>
    <p className="quiet">本机今天学习 {readMinutes(now)} 分钟 · 已累计练习 {days.size} 天</p>
  </section>
}

export function Stats({data,start,initial}: {data:Data; start:(s:Session)=>void; initial:string}) {
  const now = useReviewClock()
  const [id,setId] = useState(initial || planFor(data).bookId)
  const book = data.books.find(b=>b.id===id) ?? data.books[0]
  const report = useMemo(()=>book && bookProgress(book,data.events,now),[data.events,book,now])
  const [expanded,expand] = useState(false)
  const wordList = useRef<HTMLElement>(null)
  const [level,setLevel] = useState<number>()
  const practice = unfinishedSessions(data).find(s=>s.purpose==='difficult' && s.items[0]?.target.bookId===book?.id)
  if (!book || !report) return <section className="panel"><Empty title="从第一本词书开始" text="每次评分都会更新学习日历和掌握度。"
    action={<a className="button primary" href="#/books">选择词书</a>}/></section>
  const {counts, words, difficult, chapters} = report
  const studied = words.length-counts[0]
  const list = level===undefined ? difficult : words.filter(w=>w.level===level)
  const train = ()=>start(difficultSession(book,list.slice(0,20)))
  return <>
    <div className="page-heading"><h1>学习统计</h1>
      <Select label="查看词书" value={book.id} change={v=>{setId(v);expand(false);setLevel(undefined)}}>
        {data.books.map(b=><option key={b.id} value={b.id}>{b.title}</option>)}
      </Select>
    </div>
    <div className="reports">
      <section className="panel mastery">
        <div className="section-head"><h2>词汇掌握度</h2><span className="quiet">今日新学 {report.fresh} 词</span></div>
        <p><strong>{numberLabel(studied)}</strong> / {numberLabel(words.length)} 词已学</p>
        <div className="mastery-bar" key={book.id}>{counts.map((n,i)=>
          n>0 && <i key={i} className={'level-'+i} style={{width:(100*n/words.length)+'%'}}/>)}</div>
        <div className="levels">{levels.map((label,i)=><button key={label} aria-pressed={i===level} onClick={()=>{
            setLevel(i===level?undefined:i)
            if (window.matchMedia('(max-width:680px)').matches) {
              requestAnimationFrame(()=>wordList.current?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'}))
            }
          }}>
          <i className={'level-'+i}/>{label}<b>{numberLabel(counts[i])}</b><ChevronRight size={15}/></button>)}</div>
        <details className="explain"><summary>掌握度如何计算？</summary>
          按每个词最近一次单词或义项评分估算。未练过的词为未学习。遗忘或预计回忆率低于 60% 为陌生，待强化或低于 80% 为模糊。连续独立答对至少两次，稳定度达到 14 天且回忆率不低于 90% 计为掌握，其余为熟悉。此估算不改变复习排期。
        </details>
      </section>
      <Activity data={data} now={now}/>
      <section className="panel weak-list" ref={wordList}>
        <div className="section-head"><div><h2>{level===undefined?'顽固词':levels[level]} · {numberLabel(list.length)}</h2>
          {level===undefined && <p>遗忘至少两次且尚未掌握，每轮最多 20 词。</p>}</div>
          {level!==undefined ? <button className="text-link" onClick={()=>setLevel(undefined)}>回到顽固词</button>
            : (practice || difficult.length>0) && <button className="button primary compact" onClick={practice?()=>start(practice):train}>{practice?'继续训练':'专项训练'}<ArrowRight size={16}/></button>}
        </div>
        {!list.length ? <p className="hint">{level===undefined?'目前没有反复遗忘的词。':'这个分组还没有单词。'}</p> :
          <div className="weak-scroll" key={book.id+'-'+level}>{list.slice(0,100).map(w=><details key={w.key}>
            <summary><b lang="en">{w.word}</b><span>{level===undefined?'遗忘 '+w.misses+' 次':w.entries[0].chapter}</span></summary>
            <p>{w.entries.flatMap(e=>e.senses.map(s=>s.zh||s.en)).join('；')}</p>
          </details>)}
          {list.length>100 && <p className="hint">这里显示前 100 词，词书详情可查阅全部。</p>}</div>}
      </section>
      <section className="panel chapters">
        <div className="section-head"><h2><Layers3 size={19}/>章节进度</h2><span className="quiet">已学 / 总数</span></div>
        {Array.from(chapters).slice(0,expanded?undefined:5).map(([name,c])=><div key={name} className="chapter-row">
          <b>{name||'未分组'}</b><span className="book-progress"><span style={{width:(c.studied*100/c.total)+'%'}}/></span><span>{c.studied} / {c.total}</span>
        </div>)}
        {chapters.size>5 && <button className="text-link" onClick={()=>expand(!expanded)}>{expanded?'收起章节':'查看全部 '+chapters.size+' 个章节'}</button>}
      </section>
    </div>
  </>
}
