import { GlassButton, GlassLink } from './GlassControls.tsx'
import { NavLens } from './NavLens.tsx'
import { useMemo, useRef, useState } from 'react'
import { ArrowRight, Check, ChevronLeft, ChevronRight, Flame, Layers3 } from 'lucide-react'
import type { Data, Plan, Session } from './model.ts'
import { sessionKind, unfinishedSessions } from './model.ts'
import { useReviewClock } from './Curve.tsx'
import { bookProgress, calendar, dailyPlan, dayKey, difficultSession, levels, planFor, shiftDay } from './learning.ts'
import { Empty, numberLabel, Select } from './ui.tsx'
import { readMinutes } from './studyTime.ts'
import { dailyHistory, examProjection, periodReport, type DailyHistory } from './studyReport.ts'
import { option, recall, remember } from './preferences.ts'
import { adjustedLimit, examLimit, examPace } from './examPlan.ts'
import './report.css'

const rateLabel = (rate?:number) => rate === undefined ? '—' : rate+'%'
const shortDate = (day:string) => day.slice(5).replace('-','/')

function Trend({history,now}: {history:DailyHistory; now:Date}) {
  const [period,setPeriod] = useState(()=>option('report-period',['7','30'] as const,'7'))
  const [selected,select] = useState('')
  const {current,previous,series} = periodReport(history, now, period==='7'?7:30)
  const detail = series.find(row=>row.from===selected) ?? series[series.length-1]
  const span = (row:typeof current) => row.from===row.to ? shortDate(row.from) : shortDate(row.from)+' 至 '+shortDate(row.to)
  return <section className="panel report-trend">
    <div className="section-head"><h2>本书学习报告</h2>
      <div className="report-period"><NavLens active={period}/>
        {(['7','30'] as const).map(p=><button key={p} aria-pressed={p===period}
          onClick={()=>{setPeriod(p);select('');remember('report-period',p)}}>{p==='7'?'周报':'月报'}</button>)}
      </div>
    </div>
    <div className="report-body">
      <div>
        <b>近 {period} 天</b> <span className="quiet">· {span(current)}</span>
        <dl className="report-summary">
          <div><dt>新学词汇</dt><dd>{numberLabel(current.fresh)}<small>词</small></dd></div>
          <div><dt>练习天数</dt><dd>{current.days}<small>天</small></dd></div>
          <div><dt>累计评分</dt><dd>{numberLabel(current.attempts)}<small>次</small></dd></div>
          <div><dt>独立答对率</dt><dd>{rateLabel(current.rate)}</dd></div>
        </dl>
        <p className="hint">此前 {period} 天{previous.attempts ? '新学 '+numberLabel(previous.fresh)+' 词，独立答对率 '+rateLabel(previous.rate) : '暂无评分记录'}。</p>
      </div>
      <div>
        <div className="trend-heading"><b>独立答对率趋势</b><span className="quiet">{period==='7'?'按天':'每 5 天一组'}</span></div>
        <div className="report-bars">
          {series.map(row=><button key={row.from} aria-pressed={row===detail} onClick={()=>select(row.from)}
            aria-label={span(row)+(row.attempts?' 独立答对率 '+rateLabel(row.rate):' 暂无评分')}>
            <b>{rateLabel(row.rate)}</b>
            <i>{row.rate!==undefined && <span style={{height:row.rate+'%'}}/>}</i>
            <span>{shortDate(row.from)}</span>
          </button>)}
        </div>
        <p className="hint" aria-live="polite">{span(detail)} · {detail.attempts
          ? '新学 '+numberLabel(detail.fresh)+' 词，独立答对 '+numberLabel(detail.known)+' / '+numberLabel(detail.attempts)+' 次'
          : '暂无评分'}</p>
      </div>
    </div>
    <details className="explain"><summary>报告如何统计？</summary>
      按本机日期统计本书评分，包含今天。一个词的任一义项首次评分时计为新学，同一拼写在本书只计一次。
      独立答对率为「确定记得」次数除以全部评分次数，翻面核对后答对计入总次数。重复作答分别计次，撤销的评分不计。没有评分时显示「—」。
    </details>
  </section>
}

function Exam({bookId,now,fresh,unseen,total,plan,save,reviews}: {
  bookId:string; now:Date; fresh:number; unseen:number; total:number; plan:Plan
  save:(plan:Plan)=>void; reviews:number
}) {
  const key = 'exam-'+bookId
  const today = dayKey(now)
  const planned = bookId===plan.bookId
  const active = planned && plan.examDate && plan.examDate>today ? plan.examDate : ''
  const [date,change] = useState(()=>active || recall(key))
  const update = (value:string) => {change(value);remember(key,value)}
  const pace = examPace(today,date,fresh,unseen)
  const target = pace && adjustedLimit(pace.limit,plan.adaptive,reviews)
  const estimate = examProjection(today,date,plan.limit,fresh,unseen)
  const shortfall = target && estimate ? Math.max(0,unseen-Math.max(0,target-fresh)-(estimate.days-1)*examLimit) : 0
  const stop = () => {
    const {examDate,...fixed} = plan
    save(fixed)
  }
  return <section className="panel exam" id="exam-plan">
    <div className="section-head"><h2>考前进度估算</h2>
      {date ? <button className="text-link" onClick={()=>update('')}>清除试算日期</button>
        : <button className="text-link" onClick={()=>update(dayKey(shiftDay(now,30)))}>试算 30 天</button>}
    </div>
    <label className="exam-field">考试日期
      <input type="date" value={date} min={dayKey(shiftDay(now,1))} onChange={event=>update(event.target.value)}/>
    </label>
    <div className="exam-estimate" aria-live="polite">
      {estimate && pace && target ? <>
        距考试 {estimate.days} 天，{unseen ? <>每天需新学约 <strong>{numberLabel(pace.needed)}</strong> 词。</> : '本书新词已全部学完。'}
        {!!unseen && <>
          <p>固定每天 {plan.limit} 词，考前预计学完 {numberLabel(total-estimate.left)} / {numberLabel(total)} 词
            {estimate.left ? '，还差 '+numberLabel(estimate.left)+' 词。' : '。'}</p>
          <p>动态计划今天安排 {target} 词{target<pace.limit && '（复习较多，已减半）'}，已学 {fresh} 词。</p>
          {shortfall>0 && <p>每天最多 {examLimit} 词，考前至少还差 {numberLabel(shortfall)} 词。建议集中练习薄弱词。</p>}
        </>}
      </> : date ? '请选择今天之后的考试日期。' : '本书还有 '+numberLabel(unseen)+' 个新词，选个日期看看能学多少。'}
    </div>
    {active && <p className="report-note" role="status">已启用动态计划 · 考试日期 {active}，届时恢复每天 {plan.limit} 词。</p>}
    {pace && !!unseen && !planned && <p className="report-note">启用后会将每日学习词书切换为本书{plan.examDate && plan.examDate>today ? '，替换原考前计划' : ''}。</p>}
    <div className="actions">
      {pace && !!unseen && date!==active && <GlassButton className="button primary compact"
        onClick={()=>save({...plan,bookId,examDate:date})}>{active?'更新考试日期':'启用考前动态计划'}</GlassButton>}
      {active && <><GlassButton className="button secondary compact" onClick={stop}>改用固定词量</GlassButton>
        <a className="text-link" href="#/">查看今日计划 <ArrowRight size={15}/></a></>}
    </div>
    <p className="report-note">试算不改变计划。动态计划根据每日开始时剩余的新词和天数调整，上限 {examLimit} 词，沿用复习减量设置。考试当天不计入备考。固定词量估算未扣除复习减量。</p>
  </section>
}

function Activity({data,now,history,limit}: {data:Data; now:Date; history:DailyHistory; limit:number}) {
  const {days,streak} = useMemo(()=>calendar(data.events,now),[data.events,now])
  const [offset,setOffset] = useState(0)
  const month = new Date(now.getFullYear(),now.getMonth()+offset,1)
  const count = new Date(month.getFullYear(),month.getMonth()+1,0).getDate()
  const [selected,select] = useState('')
  const dates = Array.from({length:count},(_,i)=>dayKey(new Date(month.getFullYear(),month.getMonth(),i+1)))
  const today = dayKey(now)
  const day = dates.includes(selected)?selected:offset===0?today:dates.find(d=>days.has(d))??dates[0]
  const met = (date:string) => (history.get(date)?.fresh ?? 0) >= limit
  const achieved = dates.filter(date=>date<=today && met(date)).length
  return <section className="panel activity report-calendar">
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
        return <button key={d} disabled={d>today} aria-pressed={d===day} aria-label={d+' 全部练习 '+n+' 次，本书新学 '+(history.get(d)?.fresh??0)+' 词'+(met(d)?'，达到当前目标':'')} onClick={()=>select(d)}
          className={'heat-'+(n>=50?4:n>=20?3:n>=10?2:n?1:0)}
          style={i===0?{gridColumnStart:(month.getDay()+6)%7+1}:undefined}>{i+1}{met(d) && <Check size={12} strokeWidth={3}/>}</button>
      })}
    </div>
    <p className="month-detail" aria-live="polite">{day===today?'今天':day.slice(5).replace('-',' 月 ')+' 日'} · 本书新学 {history.get(day)?.fresh??0} 词 · 全部词书 {days.get(day)??0} 次练习</p>
    <p className="report-note">✓ 该月有 {achieved} 天新学满 {limit} 词。按当前每日词量回看本书，未还原历史计划。颜色和连续天数按全部词书统计。</p>
    <p className="quiet">本机今天学习 {readMinutes(now)} 分钟 · 已累计练习 {days.size} 天</p>
  </section>
}

export function Stats({data,start,initial,save}: {data:Data; start:(s:Session)=>void; initial:string; save:(plan:Plan)=>void}) {
  const now = useReviewClock()
  const [id,setId] = useState(initial || planFor(data).bookId)
  const book = data.books.find(b=>b.id===id) ?? data.books[0]
  const report = useMemo(()=>book && bookProgress(book,data.events,now),[data.events,book,now])
  const history = useMemo(()=>book && dailyHistory(book,data.events),[book,data.events])
  const plan = planFor(data)
  const task = useMemo(()=>book && dailyPlan(data,book,now),[data,book,now])
  const [page,setPage] = useState(0)
  const [expanded,expand] = useState(false)
  const wordList = useRef<HTMLElement>(null)
  const [level,setLevel] = useState<number>()
  const practice = unfinishedSessions(data).find(s=>s.purpose==='difficult' && s.items[0]?.target.bookId===book?.id)
  if (!book || !report || !history || !task) return <section className="panel"><Empty title="从第一本词书开始" text="每次评分都会更新学习日历和掌握度。"
    action={<GlassLink className="button primary" href="#/books">选择词书</GlassLink>}/></section>
  const {counts, words, difficult, chapters} = report
  const orderedChapters = [...chapters].sort(([a],[b])=>a.localeCompare(b,'en',{numeric:true}))
  const studied = words.length-counts[0]
  const list = level===undefined ? difficult : words.filter(w=>w.level===level)
  const size = 50
  const pages = Math.ceil(list.length/size)
  const index = Math.min(page,Math.max(0,pages-1))
  const train = ()=>start(difficultSession(book,difficult.slice(0,20)))
  const parked = unfinishedSessions(data).find(s=>sessionKind(s)==='review')
  const newWords = plan.bookId===book.id && (task.resume || task.remaining)
  const target = task.examDays && task.goal ? task.goal : plan.limit
  function nextAction() {
    if (parked) return {
      note:'上次复习还剩 '+(parked.items.length-parked.position)+' 张，先完成这一轮。',
      label:'继续复习', run:()=>start(parked),
    }
    if (task.due) return {
      note:'全部词书有 '+task.due+' 张卡片到期，本书占 '+task.bookDue+' 张。',
      label:'先复习 '+Math.min(task.due,30)+' 张', run:()=>start(task.review()),
    }
    if (practice) return {note:'本书有一轮未完成的顽固词训练。', label:'继续训练', run:()=>start(practice)}
    if (difficult.length) return {
      note:'有 '+difficult.length+' 个词反复遗忘，先练错得最多的词。',
      label:'训练 '+Math.min(difficult.length,20)+' 词', run:train,
    }
    if (newWords) return {
      note:task.remaining ? '今日还可新学 '+task.remaining+' 词。' : '新词目标已完成，再巩固本轮错词。',
      label:'继续今日计划', run:()=>start(task.resume ?? task.newCards()),
    }
  }
  const suggestion = nextAction()
  return <>
    <div className="page-heading title-actions stats-heading"><h1>学习统计</h1>
      <div className="stats-book">
        <Select compact bookPicker label="统计词书" value={book.id} change={v=>{setId(v);expand(false);setLevel(undefined);setPage(0)}}>
          {data.books.map(b=><option key={b.id} value={b.id}>{b.title}</option>)}
        </Select>
      </div>
    </div>
    {suggestion && <aside className="report-action" aria-label="学习建议">
      <span>{suggestion.note}</span>
      <GlassButton className="button primary compact" onClick={suggestion.run}>{suggestion.label}<ArrowRight size={16}/></GlassButton>
    </aside>}
    <div className="reports">
      <Trend history={history} now={now}/>
      <div className="report-column">
        <section className="panel mastery">
          <div className="section-head"><h2>词汇掌握度</h2><span className="quiet">今日新学 {report.fresh} 词</span></div>
          <p><strong>{numberLabel(studied)}</strong> / {numberLabel(words.length)} 词已学</p>
          <div className="mastery-bar" key={book.id}>{counts.map((n,i)=>
            n>0 && <i key={i} className={'level-'+i} style={{width:(100*n/words.length)+'%'}}/>)}</div>
          <div className="levels">{levels.map((label,i)=><button key={label} aria-pressed={i===level} onClick={()=>{
              setPage(0)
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
        <section className="panel weak-list" ref={wordList}>
          <div className="section-head"><div><h2>{level===undefined?'顽固词':levels[level]} · {numberLabel(list.length)}</h2>
            {level===undefined && <p>遗忘至少两次且尚未掌握，每轮最多 20 词。</p>}</div>
            {level!==undefined ? <button className="text-link" onClick={()=>{setLevel(undefined);setPage(0)}}>回到顽固词</button>
              : (practice || difficult.length>0) && <GlassButton className="button primary compact" onClick={practice?()=>start(practice):train}>{practice?'继续训练':'专项训练'}<ArrowRight size={16}/></GlassButton>}
          </div>
          {!list.length ? <p className="hint">{level===undefined?'目前没有反复遗忘的词。':'这个分组还没有单词。'}</p> :
            <><div className="weak-scroll" key={book.id+'-'+level+'-'+index}>{list.slice(index*size,(index+1)*size).map(w=><details key={w.key}>
              <summary><b lang="en">{w.word}</b><span>{level===undefined?'遗忘 '+w.misses+' 次':w.entries[0].chapter}</span></summary>
              <p>{w.entries.flatMap(e=>e.senses.map(s=>s.zh||s.en)).join('；')}</p>
            </details>)}
            </div>
            {pages>1 && <div className="report-pager">
              <button className="text-link" disabled={!index} onClick={()=>setPage(index-1)}>上一页</button>
              <Select label="跳转页码" compact value={String(index)} change={value=>setPage(Number(value))}>
                {Array.from({length:pages},(_,i)=><option key={i} value={i} data-search={String(i+1)}>第 {i+1} / {pages} 页</option>)}
              </Select>
              <button className="text-link" disabled={index+1===pages} onClick={()=>setPage(index+1)}>下一页</button>
            </div>}</>}
        </section>
        <Exam key={book.id} bookId={book.id} now={now} fresh={report.fresh} unseen={counts[0]} total={words.length} plan={plan} save={save} reviews={task.reviewGoal}/>
      </div>
      <div className="report-column">
        <Activity data={data} now={now} history={history} limit={target}/>
        <section className="panel chapters">
          <div className="section-head"><h2><Layers3 size={19}/>章节进度</h2><span className="quiet">已学 / 总数</span></div>
          <p className="report-note">单词卡计入该词所在的所有章节。例句卡只计入对应义项所在的章节。</p>
          {orderedChapters.slice(0,expanded?undefined:5).map(([name,c])=><div key={name} className="chapter-row">
            <b>{name||'未分组'}</b><span className="book-progress"><span style={{width:(c.studied*100/c.total)+'%'}}/></span><span>{c.studied} / {c.total}</span>
          </div>)}
          {chapters.size>5 && <button className="text-link" onClick={()=>expand(!expanded)}>{expanded?'收起章节':'查看全部 '+chapters.size+' 个章节'}</button>}
        </section>
      </div>
    </div>
  </>
}
