import { LiquidLens } from './GlassEffects.tsx'
import { PracticeLinks } from './Practice.tsx'
import { useContext, useMemo, useState } from 'react'
import { ArrowRight, BookOpen, CalendarDays, Check, ChevronRight, Clock3, Flame, Plus, RotateCcw, Search, SlidersHorizontal, WalletCards } from 'lucide-react'
import { OpenLookup } from './WordActions.tsx'
import type { Book, Data, Plan, Session } from './model.ts'
import { groupEntries, sessionKind, unfinishedSessions, wordKey } from './model.ts'
import { calendar, dailyPlan, planFor, shiftDay } from './learning.ts'
import { readMinutes } from './studyTime.ts'
import { dateLabel, Dialog, numberLabel, Select } from './ui.tsx'
import { useReviewClock } from './Curve.tsx'
import { College, Cover, type Install } from './College.tsx'
import { recall } from './preferences.ts'

export function bookUrl(book: Book) { return '#/books/'+encodeURIComponent(book.id) }

export function BookTile({ book, studied }: { book: Book; studied: number }) {
  const words = groupEntries(book.entries).length
  const sections = new Set(book.entries.map(entry=>entry.chapter).filter(Boolean)).size
  return <a className="book-tile" href={bookUrl(book)}>
    <LiquidLens/>
    <Cover id={book.id} cover={book.cover}/>
    <span className="book-tile-main"><strong>{book.title}</strong>
      <span>已学 {numberLabel(studied)} / {numberLabel(words)} 个词{sections ? ' · '+sections+' 个小节' : ''}</span>
      <span className="book-progress"><span style={{width:Math.min(100, studied*100/(words || 1))+'%'}}/></span>
    </span><ChevronRight size={18}/>
  </a>
}

function HomeSearch() {
  const open = useContext(OpenLookup)
  const [query,setQuery] = useState('')
  return <form className="home-search" role="search" onSubmit={event=>{
    event.preventDefault()
    open(query.trim())
    setQuery('')
  }}>
    <LiquidLens material="field"/>
    <input type="search" value={query} onChange={event=>setQuery(event.target.value)} maxLength={200}
      aria-label="主页全站查词" placeholder="全站查词" spellCheck={false} autoCapitalize="none" autoComplete="off" enterKeyHint="search"/>
    <button type="submit" aria-label="全站查词" aria-haspopup="dialog"><Search size={18}/></button>
  </form>
}

function PlanDialog({data,save,close}: {data:Data; save:(v:Plan)=>void; close:()=>void}) {
  const [plan,setPlan] = useState(()=>planFor(data))
  const changedBook = planFor(data).bookId!==plan.bookId
  return <Dialog title="调整每日计划" onClose={close}>
    <div className="dialog-body plan-form">
      <Select label="新词词书" value={plan.bookId} change={bookId=>setPlan({...plan,bookId})}>
        {data.books.map(b=><option key={b.id} value={b.id}>{b.title}</option>)}
      </Select>
      <fieldset><legend>每天学习的新词数</legend><div className="plan-limits">
        {[10,20,30,50].map(limit=><button type="button" key={limit} aria-pressed={limit===plan.limit} onClick={()=>setPlan({...plan,limit})}>{limit} 词</button>)}
      </div></fieldset>
      <label className="setting-row"><span><strong>复习多时，少学新词</strong>
        <small>今日到期复习总量达到 {plan.limit*2} 张时，新词目标减至 {Math.ceil(plan.limit/2)} 个。</small></span>
        <input type="checkbox" role="switch" checked={plan.adaptive} onChange={event=>setPlan({...plan,adaptive:event.target.checked})}/>
      </label>
      <label className="setting-row"><span><strong>乱序背新词</strong>
        <small>开启后，每轮从全书未学词中随机抽取。关闭时按词书顺序学习。</small></span>
        <input type="checkbox" role="switch" checked={!!plan.shuffle} onChange={event=>setPlan({...plan,shuffle:event.target.checked})}/>
      </label>
      <p className="hint">复习涵盖全部词书。已开始的一轮保留原有顺序，可在卡片页打乱剩余卡片。</p>
      {changedBook && <p className="hint">每本词书单独保存进度。切回这本书后，可以接着原来的顺序学。</p>}
    </div>
    <div className="dialog-actions"><button className="button secondary" onClick={close}>取消</button>
      <button className="button primary" onClick={()=>{save(plan);close()}}>保存计划</button></div>
  </Dialog>
}

function Ring({value}:{value:number}) {
  return <div className={'today-ring'+(value===100?' complete':'')}>
    <LiquidLens material="orb"/>
    <svg viewBox="0 0 152 152" aria-hidden="true"><circle cx="76" cy="76" r="66"/>
      <circle cx="76" cy="76" r="66" pathLength="100" strokeDasharray={value+' 100'} transform="rotate(-90 76 76)"/>
    </svg>
    <b>{value}<small>%</small></b><span>今日进度</span>
  </div>
}

const taskLabel = { book:'书本阅读', cards:'自由练习', review:'复习', daily:'每日新词', difficult:'顽固词训练',
  starred:'生词练习', mistakes:'错词练习', spelling:'拼写', dictation:'听写' }

type Props = { data:Data; install:Install; start:(s:Session)=>void; save:(v:Plan)=>void }
export function Dashboard({data,install,start,save}: Props) {
  const [editing,setEditing] = useState(false)
  const now = useReviewClock()
  const plan = planFor(data)
  const book = data.books.find(b=>b.id===plan.bookId)
  const task = useMemo(()=>book && dailyPlan(data,book,now),[data,book,now])
  const { streak } = useMemo(()=>calendar(data.events,now),[data.events,now])
  const daily = task?.resume
  const sessions = unfinishedSessions(data).flatMap(s=>s.purpose==='daily' && s.scope?.bookId===plan.bookId ? (daily?[daily]:[]) : [s])
  const review = sessions.find(s=>sessionKind(s)==='review' && s.title==='到期复习')
  const last = data.books.find(b=>b.id===recall('last-book')) ?? book
  const heading = <div className="dashboard-heading">
    <p className="today"><CalendarDays size={15}/> {dateLabel(now)} · {now.toLocaleDateString('zh-CN',{weekday:'long'})}</p>
    <h1>今天，翻几页。</h1>
  </div>
  if (!book || !task) return <div className="welcome">
    <section className="welcome-banner">
      <LiquidLens/>
      {heading}
      <p>选一本词书，开始每天的阅读和复习。</p>
      <div className="actions"><HomeSearch/><a href="#/import" className="button primary"><LiquidLens material="control"/><Plus size={17}/>导入自己的词书</a></div>
      <div className="paper-art" aria-hidden="true"><i/><i/><div><b>Aa</b><span>vocabulary</span><em/><em/></div></div>
    </section>
    <College install={install}/>
  </div>
  const hasDue = !!(review || task.due)
  const hasNew = !!(daily || task.remaining)
  const complete = !hasDue && !hasNew
  const goReview = ()=>start(review ?? task.review())
  const goNew = ()=>start(daily ?? task.newCards())
  const remaining = task.unseen
  const minutes = readMinutes(now)
  const finish = shiftDay(now,task.daysLeft)
  const finishLabel = (finish.getFullYear()===now.getFullYear()?'':finish.getFullYear()+'年') + dateLabel(finish)
  return <>
    <div className="day-heading">{heading}
      <div className="day-tools">
        <HomeSearch/>
        <button className="button secondary compact" onClick={()=>setEditing(true)}><LiquidLens material="control"/><SlidersHorizontal size={16}/>调整计划</button>
      </div>
    </div>
    <section className="day-plan">
      <LiquidLens/>
      <div className="day-copy">
        <a className="book-caption" href={bookUrl(book)}><BookOpen size={16}/>{book.title}<ChevronRight size={15}/></a>
        <h2>{complete ? '今日计划已完成' : hasDue ? review ? '继续上次复习' : '先复习 '+task.due+' 张卡片' : daily ? task.remaining ? '今天还有 '+task.remaining+' 个新词' : '再练本轮错词' : '今天还有 '+task.remaining+' 个新词'}</h2>
        <div className="day-numbers"><span>{task.goal ? <>{(daily ? daily.shuffled : plan.shuffle) && '乱序'}新词 <b>{task.fresh}</b> / {task.goal}</> : '全书已学'}</span><span>{task.reviewGoal ? <>复习 <b>{task.reviewed}</b> / {task.reviewGoal}</> : '暂无到期复习'}</span></div>
        <div className="actions">
          {hasDue && <button className="button primary" onClick={goReview}><LiquidLens material="control"/><RotateCcw size={16}/>{review?'继续复习':'开始复习'}</button>}
          {hasNew && <button className={'button '+(hasDue?'secondary':'primary')} onClick={goNew}><LiquidLens material="control"/>{daily?'继续背单词':'学习新词'}<ArrowRight size={16}/></button>}
          {complete && <a href="#/stats" className="button primary"><LiquidLens material="control"/><Check size={16}/>查看学习统计</a>}
          {(!hasNew || !hasDue) && last && <a href={bookUrl(last)} className="button secondary"><LiquidLens material="control"/>进入上次词书</a>}
        </div>
      </div>
      <Ring value={task.percent}/>
    </section>
    <div className="day-notes">
      <a href="#/stats"><Flame size={16}/>连续练习 {streak} 天</a><span title="本机今日学习用时"><Clock3 size={16}/>今日 {minutes} 分钟</span>
      <span>{task.adjusted<plan.limit?'今日新词减半 · ':''}{remaining ? '按计划预计 '+(task.daysLeft?finishLabel:'今天')+' 学完全书新词' : '全书已学完'}</span>
    </div>
    <PracticeLinks/>
    {sessions.length>0 && <section className="continue-list"><h2>继续学习</h2>{sessions.map(s=>
      <button key={s.id} onClick={()=>start(s)}><span className="task-icon">{s.mode==='book'?<BookOpen size={18}/>:<WalletCards size={18}/>}</span>
        <span><small>{s.purpose==='daily' && s.scope?.bookId!==plan.bookId ? '其他词书新词' : taskLabel[sessionKind(s)]}{s.shuffled && ' · 乱序'}</small><b>{s.title.replace(/^(每日新词|顽固词训练) · /,'')}</b></span>
        <span>第 {s.position+1} / {s.items.length} {s.mode==='book'?'词':'张'}</span><ChevronRight size={17}/>
      </button>)}</section>}
    <section className="my-shelf"><div className="section-head"><h2>我的词书</h2><a href="#/books" className="text-link">全部词书 <ArrowRight size={15}/></a></div>
      <div className="library-grid">{[book,...data.books.filter(b=>b!==book)].slice(0,2).map(b=><BookTile key={b.id} book={b} studied={studiedWords(data,b)}/>)}</div>
    </section>
    {editing && <PlanDialog data={data} save={save} close={()=>setEditing(false)}/>}
  </>
}

export function studiedWords(data: Data, book: Book) {
  const senses = new Map(book.entries.flatMap(entry=>entry.senses.map(sense=>[sense.id,wordKey(entry.word)] as const)))
  return new Set(data.events.filter(e=>e.target.bookId===book.id).map(e=>e.target.kind==='word'?e.target.id:senses.get(e.target.id)).filter(Boolean)).size
}

export function Library({data,install}:Pick<Props,'data'|'install'>) {
  return <>
    <div className="page-heading"><div><h1>我的词书</h1><p className="page-intro">按章节阅读，或用卡片自由练习。</p></div>
      <a className="button primary" href="#/import"><Plus size={18}/> 导入词书</a></div>
    {!!data.books.length && <PracticeLinks/>}
    {!!data.books.length && <div className="library-grid">{[...data.books].reverse().map(b=>
      <BookTile key={b.id} book={b} studied={studiedWords(data,b)}/>)}</div>}
    <College books={data.books} install={install}/>
  </>
}
