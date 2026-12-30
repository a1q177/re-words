import { GlassButton, GlassLink } from './GlassControls.tsx'
import { NavLens } from './NavLens.tsx'
import { useMemo, useRef, useState } from 'react'
import { ArrowRight, CalendarDays, ChartSpline, CheckCircle2, Layers } from 'lucide-react'
import { getReviewQueue, ratingLabels, resolveItem, sessionKind, startReview, targetKey, unfinishedSessions } from './model.ts'
import type { Data, ReviewEvent, Session, Target } from './model.ts'
import { Dialog, Empty, Listen, numberLabel, Select } from './ui.tsx'
import { CurveDialog, useReviewClock } from './Curve.tsx'
import { Forecast } from './Forecast.tsx'
import { whenLabel } from './memory.ts'
import { reviewQueues, reviewWeek } from './review.ts'

const filters = [
  { id:'due', name:'已到期', title:'到期复习' },
  { id:'again', name:'需重学', title:'需重学' },
  { id:'hard', name:'待强化', title:'待强化' },
  { id:'all', name:'全部', title:'全部计划' },
] as const

function Schedule({ events, now, book, close }: { events: ReviewEvent[]; now: Date; book: string; close: () => void }) {
  const week = reviewWeek(events, now)
  const peak = Math.max(1, ...week.map(day => day.count))
  return <Dialog wide title="复习计划" onClose={close}>
    <div className="dialog-body schedule">
      <h3>未来七天 · {book}</h3>
      <p>今天包含之前到期、尚未复习的卡片。每次评分后会更新计划。</p>
      <div className="schedule-week">
        {week.map(({ label, count }) => <div key={label}>
          <b>{count}</b><i style={{height:Math.max(2, count / peak * 62)}}/><span>{label}</span>
        </div>)}
      </div>
      <Forecast events={events} now={now}/>
    </div>
  </Dialog>
}

export function ReviewPage({ data, start }: { data: Data; start: (session: Session) => void }) {
  const parked = unfinishedSessions(data).find(s => sessionKind(s) === 'review')
  const [selected, setSelected] = useState<typeof filters[number]>(filters[0])
  const [bookId, setBookId] = useState('')
  const [page, setPage] = useState(0)
  const [plan, setPlan] = useState(false)
  const [pending, setPending] = useState<Session>()
  const [expanded, setExpanded] = useState<{word:string; target:Target}>()
  const list = useRef<HTMLDivElement>(null)
  const now = useReviewClock()
  const rows = useMemo(() => getReviewQueue(data, 'all', now), [data, now])
  const scope = data.books.find(book => book.id === bookId)
  const queues = useMemo(() => reviewQueues(rows, scope?.id ?? '', now), [rows, scope, now])
  const latest = useMemo(() => queues.all.map(row => row.event), [queues])
  const queue = queues[selected.id]
  const next = queues.all[queues.due.length]
  const dueOnly = selected.id === 'due'
  const early = dueOnly ? 0 : queue.filter(row => Date.parse(row.event.dueAt) > now.getTime()).length
  const max = Math.max(0, Math.ceil(queue.length / 20) - 1)
  const activePage = Math.min(page, max)
  function turn(to: number) {
    setPage(to)
    list.current?.scrollIntoView({block:'start'})
    list.current?.focus({preventScroll:true})
  }
  function begin() {
    const title = selected.title + (scope ? ' · '+scope.title : '')
    const session = startReview(queue.map(row => row.item), title)
    if (parked) setPending(session)
    else start(session)
  }
  const first = !rows.length || !queues.all.length
  const emptyTitle = !queues.all.length ? '从第一张词卡开始' : dueOnly ? '当前已复习完' : '暂无'+selected.name+'的卡片'
  return <>
    <div className="page-heading title-actions">
      <h1>复习</h1>
      {!!queues.all.length && <GlassButton className="button secondary compact" aria-haspopup="dialog" onClick={() => setPlan(true)}><CalendarDays size={17}/>复习计划</GlassButton>}
    </div>
    {parked && <button className="resume-line" onClick={() => start(parked)}>继续上次复习 · {parked.title}
      <span>{parked.position+1} / {parked.items.length} →</span></button>}
    <section className="panel review-sheet" aria-label="复习队列">
      {!!rows.length && <div className="review-tools">
        <div role="group" aria-label="选择复习队列" className="review-filters"><NavLens active={selected.id}/>
          {filters.map(option => <button key={option.id} aria-pressed={option.id === selected.id}
            onClick={() => { setSelected(option); setPage(0) }}>
            {option.name}<span>{numberLabel(queues[option.id].length)}</span>
          </button>)}
        </div>
        {data.books.length > 1 && <Select bookPicker label="复习词书" value={scope?.id ?? ''} change={id => {setBookId(id); setPage(0)}}>
          <option value="">全部词书</option>
          {data.books.map(book => <option value={book.id} key={book.id}>{book.title}</option>)}
        </Select>}
      </div>}
      {!queue.length ? <Empty icon={first ? <Layers/> : <CheckCircle2/>} title={emptyTitle}
        text={first ? '在记忆卡片中给单词评分，这里就会显示下次复习时间。' :
          dueOnly && next ? '下一张将于'+whenLabel(next.event.dueAt, now)+'到期。' : '上次评分为「'+selected.name+'」的卡片会显示在这里。'}
        action={first ? <GlassLink className="button primary" href={scope ? '#/books/'+encodeURIComponent(scope.id) : '#/books'}>{data.books.length ? '打开词书' : '选择词书'}</GlassLink> :
          <GlassButton className="button secondary" onClick={() => { setSelected(filters[3]); setPage(0) }}>查看全部卡片</GlassButton>}/>
        : <>
          <div className="review-summary">
            <div aria-live="polite"><h2><b>{numberLabel(queue.length)}</b> 张{dueOnly ? '待复习' : selected.id==='all' ? '已学卡片' : selected.name}</h2>
              <p>{early ? '其中 '+numberLabel(early)+' 张未到期，提前评分会调整复习时间。' : dueOnly ? '按预计回忆率排序，先复习容易忘的词。' : '按到期时间排序，最早到期的排在前面。'}</p>
            </div>
            <GlassButton className="button primary" onClick={begin}>{early ? '开始练习' : '开始复习'}<ArrowRight size={17}/></GlassButton>
          </div>
          <div className="review-list" ref={list} tabIndex={-1}>
            <div className="review-cols" aria-hidden="true"><span>词卡</span><span>上次评分</span><span>到期时间</span><span>历史</span></div>
            {queue.slice(activePage * 20, (activePage+1) * 20).map(({ event, item }) => {
              const book = data.books.find(b => b.id === item.target.bookId)!
              const { word, sense } = resolveItem(book, item)
              return <div key={targetKey(item.target)} className="review-row">
                <Listen text={word} label={'朗读 '+word}/>
                <button className="review-detail" title="查看记忆曲线与复习历史" onClick={() => setExpanded({word, target:item.target})}>
                  <span className="review-word"><strong lang="en">{word}</strong>
                    <small>{sense ? '例句卡' : '单词卡'} · {book.title}</small></span>
                  <span className={'last-rating '+event.rating}>{ratingLabels[event.rating]}</span>
                  <time dateTime={event.dueAt}>{whenLabel(event.dueAt, now)}</time>
                  <ChartSpline size={18} aria-label="查看记忆曲线与复习历史"/>
                </button>
              </div>
            })}
          </div>
          {max > 0 && <div className="pagination"><GlassButton className="button secondary compact" disabled={!activePage} onClick={() => turn(activePage-1)}>上一页</GlassButton>
            <span>{activePage+1} / {max+1}</span><GlassButton className="button secondary compact" disabled={activePage>=max} onClick={() => turn(activePage+1)}>下一页</GlassButton></div>}
        </>}
    </section>
    {plan && <Schedule events={latest} now={now} book={scope?.title ?? '全部词书'} close={() => setPlan(false)}/>}
    {expanded && <CurveDialog {...expanded} events={data.events} close={() => setExpanded(undefined)}/>}
    {pending && parked && <Dialog title="开始新一轮复习？" onClose={() => setPending(undefined)}>
      <div className="dialog-body"><p>上次「{parked.title}」还有 {parked.items.length-parked.position} 张。开始新一轮会替换上次的队列，已完成的评分会保留。</p></div>
      <div className="dialog-actions"><GlassButton className="button secondary" onClick={() => start(parked)}>继续上次</GlassButton>
        <GlassButton className="button primary" onClick={() => start(pending)}>开始新一轮</GlassButton></div>
    </Dialog>}
  </>
}
