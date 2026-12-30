import { useEffect, useId, useState } from 'react'
import { TrendingDown } from 'lucide-react'
import { durationLabel, intervalOf, memoryOf, nextReview, retention, RULE_VERSION, whenLabel } from './memory.ts'
import { ratingLabels, targetKey } from './model.ts'
import type { Rating, ReviewEvent, Target } from './model.ts'
import { Dialog } from './ui.tsx'
import { Word } from './Word.tsx'
import { NavLens } from './NavLens.tsx'

export function useReviewClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const update = () => setNow(new Date())
    const timer = window.setInterval(update, 15000)
    window.addEventListener('focus', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  return now
}

export function MemoryChart({ minutes, after, reviewIn }: { minutes: number; after: number; reviewIn?: number }) {
  const id = useId()
  const y = (v: number) => 14 + (1 - v) * 420
  const horizon = 4 * minutes
  const review = Math.min(Math.max(1, reviewIn ?? minutes), horizon)
  const points = (recall: (t: number) => number) => Array.from({ length: 101 }, (_, i) => {
    const t = horizon * i / 100
    return [45 + i * 3.36, y(recall(t))] as const
  })
  const path = (values: readonly (readonly [number, number])[]) =>
    values.map(([x, v], i) => (i ? 'L' : 'M') + x.toFixed(2) + ' ' + v.toFixed(2)).join(' ')
  const skipped = path(points(t => retention(t, minutes)))
  const reinforced = path(points(t => t < review ? retention(t, minutes) : retention(t - review, after)))
  const xReview = 45 + 336 * review / horizon
  return <svg className="memory-chart" viewBox="0 0 394 168" role="img"
    aria-label={'预计在' + durationLabel(minutes) + '后回忆率降到百分之九十，计划在' + durationLabel(review) + '后复习'}>
    <defs><linearGradient id={id} x2="0" y2="1">
      <stop stopColor="#37977d" stopOpacity=".28"/><stop offset="1" stopColor="#37977d" stopOpacity="0"/>
    </linearGradient></defs>
    {[100,90,80,70].map(v => <g key={v}>
      <text x="36" y={y(v/100)+4} textAnchor="end">{v}%</text>
      <path d={'M45 '+y(v/100)+'h336'} stroke={v===90?'#c2863b':'#e2e9e6'} strokeDasharray={v===90?'5 3':''}/>
    </g>)}
    <path d={skipped} fill="none" stroke="#899b9a" strokeWidth="2" strokeDasharray="4 4"/>
    <path d={reinforced+'L381 140H45Z'} fill={'url(#'+id+')'}/>
    <path d={reinforced} fill="none" stroke="#18735f" strokeWidth="2.6" strokeLinecap="round"/>
    <path d="M129 56V141" stroke="#bd7b2f" strokeDasharray="3 3"/>
    <circle cx="129" cy="56" r="5" fill="#d78a2e" stroke="white" strokeWidth="2"/>
    <text x="117" textAnchor="end" y="76" className="threshold">90% 回忆</text>
    <path d={'M'+xReview.toFixed(2)+' 14V140'} stroke="#18735f" strokeWidth="1.5" strokeDasharray="2 3"/>
    <circle cx={xReview} cy="14" r="4" fill="#18735f" stroke="white" strokeWidth="1.8"/>
    <text x={xReview > 330 ? xReview - 7 : xReview + 7} y="149" textAnchor={xReview > 330 ? 'end' : 'start'} className="threshold">复习</text>
    <text x="45" y="160">起点</text>
    {[1,2,4].map(k=><text key={k} x={45+k*84} y="160" textAnchor={k===4?'end':'middle'}>{durationLabel(k*minutes)}</text>)}
  </svg>
}

export function CurveDialog({ word, target, events, close }: {
  word: string; target: Target; events: ReviewEvent[]; close: () => void
}) {
  const now = useReviewClock()
  const [scenario,setScenario] = useState<Rating | null>(null)
  const history = events.filter(event => targetKey(event.target) === targetKey(target))
    .sort((a,b)=>Date.parse(b.occurredAt)-Date.parse(a.occurredAt))
  const last = history[0]
  const preview = nextReview(last, scenario ?? 'known', now.getTime())
  const current = last && !scenario
  const next = current ? last.dueAt : preview.dueAt
  const minutes = current ? memoryOf(last).stability : preview.stability
  const reviewIn = current ? intervalOf(last) : preview.minutes
  const projection = current ? last : {
    ...preview, occurredAt:now.toISOString(), rating:scenario ?? 'known', target, id:'', sessionId:'', ruleVersion:RULE_VERSION,
  }
  const afterReview = nextReview(projection, 'known', Date.parse(next))
  const after = afterReview.stability
  return <Dialog title="记忆曲线" onClose={close}>
    <div className="curve-content">
      <div className="curve-name"><Word as="strong" text={word}/><span>{target.kind === 'sense' ? '例句卡' : '单词卡'} · {history.length} 次练习</span></div>
      <div className="curve-scenarios"><NavLens active={scenario ?? (last ? -1 : 'known')}/>
        {last && <button aria-pressed={!scenario} onClick={()=>setScenario(null)}>当前</button>}
        {(['again','hard','known'] as const).map(rating=>
          <button key={rating} aria-pressed={scenario ? scenario===rating : !last && rating==='known'}
            onClick={()=>setScenario(rating)}>{rating==='again'?'不记得':ratingLabels[rating]}</button>)}
      </div>
      <div className="curve-time"><span><TrendingDown size={16}/>{current?'当前计划':'试算结果'}</span>
        <strong>{current && Date.parse(next)<=now.getTime() ? '已到期' : whenLabel(next,now)}</strong></div>
      <MemoryChart minutes={minutes} after={after} reviewIn={reviewIn}/>
      <div className="curve-key"><span>按时复习并记得</span><span>跳过这次复习</span></div>
      <p>{current ? '从上次评分起算。' : '仅试算，不改变进度。'}
        如果到时能独立想起，预计再隔 {durationLabel(afterReview.minutes)} 复习。曲线按每张词卡的练习记录估算，以 90% 回忆率为目标。</p>
      {last && <div className="curve-log"><strong>最近练习</strong>
        {history.slice(0,4).map(event=><div key={event.id}><span>{whenLabel(event.occurredAt,now)}</span>
          <span>{ratingLabels[event.rating]}</span><span>{durationLabel(intervalOf(event))}后复习</span></div>)}</div>}
    </div>
  </Dialog>
}
