import { GlassButton, GlassLink, GlassSwitch } from './GlassControls.tsx'
import { NavLens } from './NavLens.tsx'
import { PlanPanel, ShelfGlass } from './GlassEffects.tsx'
import { PracticeLinks } from './PracticeLinks.tsx'
import { useMemo, useState } from 'react'
import { ArrowRight, BookOpen, CalendarDays, Check, ChevronRight, Clock3, Flag, Flame, RotateCcw, WalletCards, SlidersHorizontal, Upload, CircleHelp } from 'lucide-react'
import type { Book, Data, Plan, Session } from './model.ts'
import { entryIndex, sessionKind, unfinishedSessions } from './model.ts'
import { calendar, dailyPlan, dayKey, planFor, reviewLimit, shiftDay, studiedCount } from './learning.ts'
import { whenLabel } from './memory.ts'
import { readMinutes } from './studyTime.ts'
import { dateLabel, Dialog, numberLabel, Select } from './ui.tsx'
import { useReviewClock } from './Curve.tsx'
import { College, Cover, type Install } from './College.tsx'
import { recall } from './preferences.ts'
import './dashboard-plan.css'

export function bookUrl(book: Book) { return '#/books/'+encodeURIComponent(book.id) }

export function BookTile({ book, studied, planned }: { book: Book; studied: number; planned:boolean }) {
  const { words:{size:words}, sections } = entryIndex(book)
  const percent = Math.min(100, studied*100/(words || 1))
  return <a className="book-tile" data-planned={planned||undefined} href={bookUrl(book)}>
    <ShelfGlass key={book.cover?.color}/>
    <Cover id={book.id} cover={book.cover}/>
    <span className="book-tile-main"><strong>{book.title}{planned && <Check size={15} aria-label="每日学习词书" strokeWidth={3}/>}</strong>
      <span>已学 {numberLabel(studied)} / {numberLabel(words)} 个词{sections ? ' · '+sections+' 个小节' : ''}</span>
      <span className="book-progress"><span style={{width:percent+'%'}}/></span>
      <span className="glass-only book-percent">{percent>0 && percent<1 ? '<1' : Math.floor(percent)}%</span>
    </span><ChevronRight size={18}/>
  </a>
}

function PlanDialog({data,save,close}: {data:Data; save:(v:Plan)=>void; close:()=>void}) {
  const [plan,setPlan] = useState(()=>planFor(data))
  const original = planFor(data)
  const changedBook = original.bookId!==plan.bookId
  const exam = plan.examDate && plan.examDate > dayKey(new Date())
  return <Dialog title="调整每日计划" onClose={close}>
    <div className="dialog-body plan-form">
      <Select bookPicker label="新词词书" value={plan.bookId} change={bookId=>setPlan({...plan,bookId,examDate:bookId===original.bookId?original.examDate:undefined})}>
        {data.books.map(b=><option key={b.id} value={b.id}>{b.title}</option>)}
      </Select>
      {exam && <div className="plan-exam"><p>考前动态计划 · {plan.examDate} 考试。每天按剩余时间调整，考试当天恢复下方词量。</p>
        <button className="text-link" onClick={()=>setPlan({...plan,examDate:undefined})}>改用固定词量</button></div>}
      <fieldset><legend>{exam?'考后每天的新词数':'每天学习的新词数'}</legend><div className="plan-limits"><NavLens active={plan.limit}/>
        {[10,20,30,50].map(limit=><button type="button" key={limit} aria-pressed={limit===plan.limit} onClick={()=>setPlan({...plan,limit})}>{limit} 词</button>)}
      </div></fieldset>
      <label className="setting-row"><span><strong>复习多时，少学新词</strong>
        <small>{exam?'到期复习总量达到当日新词目标的两倍时，新词减半。':`今日到期复习总量达到 ${plan.limit*2} 张时，新词目标减至 ${Math.ceil(plan.limit/2)} 个。`}</small></span>
        <GlassSwitch checked={plan.adaptive} onChange={event=>setPlan({...plan,adaptive:event.target.checked})}/>
      </label>
      <label className="setting-row"><span><strong>乱序背新词</strong>
        <small>开启后，每轮从全书未学词中随机抽取。关闭时按词书顺序学习。</small></span>
        <GlassSwitch checked={!!plan.shuffle} onChange={event=>setPlan({...plan,shuffle:event.target.checked})}/>
      </label>
      <p className="hint">复习涵盖全部词书。已开始的一轮保留原有顺序，可在卡片页打乱剩余卡片。</p>
      {changedBook && <p className="hint">每本词书单独保存进度。{original.examDate && '切换后将关闭原词书的考前动态计划。'}</p>}
    </div>
    <div className="dialog-actions"><GlassButton className="button secondary" onClick={close}>取消</GlassButton>
      <GlassButton className="button primary" onClick={()=>{save(plan);close()}}>保存计划</GlassButton></div>
  </Dialog>
}

const taskLabel = { book:'书本阅读', cards:'自由练习', review:'复习', daily:'每日新词', difficult:'顽固词训练',
  starred:'生词练习', mistakes:'错词练习', spelling:'拼写', dictation:'听写',
  enZh:'英译中', zhEn:'中译英', cloze:'例句填空', confusable:'易混词辨析', rapid:'限时回忆' }

type Props = { data:Data; install:Install; start:(s:Session)=>void; save:(v:Plan)=>void; showGuide:()=>void }
export function Dashboard({data,install,start,save,showGuide}: Props) {
  const [editing,setEditing] = useState(false)
  const now = useReviewClock()
  const plan = planFor(data)
  const book = data.books.find(b=>b.id===plan.bookId)
  const task = useMemo(()=>book && dailyPlan(data,book,now),[data,book,now])
  const { streak } = useMemo(()=>calendar(data.events,now),[data.events,now])
  const daily = task?.resume
  const sessions = unfinishedSessions(data)
  // All review filters share one queue. Resume it regardless of its display title.
  const review = sessions.find(s=>sessionKind(s)==='review')
  const others = sessions.filter(s=>s!==review && !(s.purpose==='daily' && s.scope?.bookId===plan.bookId))
  const last = data.books.find(b=>b.id===recall('last-book'))
  const repeats = daily ? daily.items.length - new Set(daily.items.map(item=>item.target.id)).size : 0
  const heading = <div className="dashboard-heading">
    <p className="today"><CalendarDays size={15}/> {dateLabel(now)} · {now.toLocaleDateString('zh-CN',{weekday:'long'})}</p>
    <h1>今天，翻几页<span>。</span></h1>
  </div>
  if (!book || !task) return <div className="welcome">
    <PlanPanel>
      <div className="dashboard-heading"><h1>先选一本词书</h1></div>
      <p>每天 20 个新词，随时可调。</p>
      <div className="first-actions">
        <GlassLink className="button secondary compact" href="#/import"><Upload size={15}/>导入 TXT</GlassLink>
        <button className="text-link" onClick={showGuide}><CircleHelp size={15}/>新手教程</button>
      </div>
    </PlanPanel>
    <College install={install}/>
  </div>
  const hasDue = !!(review || task.due)
  const hasNew = !!(daily || task.remaining)
  const complete = !hasDue && !hasNew
  const goReview = ()=>start(review ?? task.review())
  const goNew = ()=>start(daily ?? task.newCards())
  const remaining = task.unseen
  const progress = (s:Session)=> '第 '+(s.position+1)+' / '+s.items.length+(s.mode==='book'?' 词':' 张')
  const minutes = readMinutes(now)
  const finish = shiftDay(now,task.daysLeft)
  const finishLabel = (finish.getFullYear()===now.getFullYear()?'':finish.getFullYear()+'年') + dateLabel(finish)
  return <>
    <div className="day-heading">{heading}</div>
    <PlanPanel plan={{percent:task.percent,edit:()=>setEditing(true)}}>
      <div className="day-copy">
        <a className="book-caption" href={bookUrl(book)}><BookOpen size={16}/><span>{book.title}</span><ChevronRight size={15}/></a>
        <h2>{review ? '继续上次复习' : hasDue ? '先复习 '+task.due+' 张卡片' : complete ? '今日计划已完成' :
          task.remaining ? '今天还有 '+task.remaining+' 个新词' : '再练本轮错词'}</h2>
        <div className="day-numbers">
          {review ? <span className="review-caption" title={review.title}>{review.title}</span> :
            <span>{task.goal ? <>{(daily ? daily.shuffled : plan.shuffle) && '乱序'}新词 <b>{task.fresh}</b> / {task.goal}</> : '全书已学'}</span>}
          {task.reviewGoal>0 ? <span>复习 <b>{task.reviewed}</b> / {task.reviewGoal}</span> :
            !review && !repeats && <span>暂无到期复习</span>}
          {!review && !!repeats && <span>错词加练 {repeats} 张</span>}
        </div>
        <div className="actions">
          {hasDue && <GlassButton className="button primary" onClick={goReview}><RotateCcw size={16}/>
            {review?'继续 · '+progress(review):task.due>reviewLimit?'先复习 '+reviewLimit+' 张':'开始复习'}</GlassButton>}
          {hasNew && <GlassButton className={'button '+(hasDue?'secondary':'primary')} onClick={goNew}>
            {daily?hasDue?'继续新词':'继续 · '+progress(daily):'学习新词'}{!daily && <ArrowRight size={16}/>}</GlassButton>}
          {complete && <GlassLink href="#/stats" className="button primary"><Check size={16}/>查看学习统计</GlassLink>}
          {(!hasDue || !hasNew) && <GlassButton className="button secondary" aria-haspopup="dialog" onClick={()=>setEditing(true)}>
            <SlidersHorizontal size={16}/>调整计划</GlassButton>}
        </div>
      </div>
    </PlanPanel>
    <div className="day-notes">
      <a href="#/stats"><Flame size={16}/>连续练习 {streak} 天</a>
      <span title="本机今日学习用时"><Clock3 size={16}/>今日 {minutes} 分钟</span>
      {hasDue && hasNew && <button className="text-link" aria-haspopup="dialog" onClick={()=>setEditing(true)}><SlidersHorizontal size={15}/>调整计划</button>}
      {!hasDue && task.nextDueAt && <a href="#/review">下次复习 · {whenLabel(task.nextDueAt,now)}</a>}
      <a href={'#/stats/'+encodeURIComponent(book.id)}><Flag size={15} aria-hidden="true"/>
        {task.adjusted<task.limit?'今日新词减半 · ':''}{task.examDays>0?'距考试 '+task.examDays+' 天 · 今日目标 '+task.goal+' 词':
        remaining ? '按计划预计 '+(task.daysLeft?finishLabel:'今天')+' 学完全书新词' : '全书已学完'}</a>
    </div>
    <PracticeLinks/>
    {others.length>0 && <section className="continue-list"><h2>其他学习任务</h2>{others.map(s=>
      <button key={s.id} onClick={()=>start(s)}><span className="task-icon">{s.mode==='book'?<BookOpen size={18}/>:<WalletCards size={18}/>}</span>
        <span><small>{s.purpose==='daily' ? '其他词书新词' : taskLabel[sessionKind(s)]}{s.shuffled && ' · 乱序'}</small><b>{s.title.replace(/^(每日新词|顽固词训练) · /,'')}</b></span>
        <span>{progress(s)}</span><ChevronRight size={17}/>
      </button>)}</section>}
    <section className="my-shelf"><div className="section-head"><h2>我的词书</h2><a href="#/books" className="text-link">全部词书 <ArrowRight size={15}/></a></div>
      <div className="library-grid">{[...new Set([book,last??book,...data.books])].slice(0,2).map(b=><BookTile key={b.id} book={b} planned={b===book} studied={studiedCount(data,b)}/>)}</div>
    </section>
    {editing && <PlanDialog data={data} save={save} close={()=>setEditing(false)}/>}
  </>
}

export function Library({data,install}:Pick<Props,'data'|'install'>) {
  const {bookId}=planFor(data)
  return <>
    <div className="page-heading library-heading"><div>
      <div className="title-actions">
        <h1>我的词书</h1>
        <GlassLink className="button secondary compact" href="#/import"><Upload size={16}/>导入词书</GlassLink>
      </div>
      <p className="page-intro">按章节阅读，或用卡片自由练习。</p>
    </div></div>
    {!!data.books.length && <PracticeLinks/>}
    {!!data.books.length && <div className="library-grid">{[...data.books].reverse().map(b=>
      <BookTile key={b.id} book={b} planned={b.id===bookId} studied={studiedCount(data,b)}/>)}</div>}
    <College books={data.books} install={install}/>
  </>
}
