import { NavLens } from './NavLens.tsx'
import { useId, useMemo, useState } from 'react'
import { ChartSpline, CircleHelp } from 'lucide-react'
import { forecast, sampleCount } from './forecast.ts'
import type { WindowDays } from './forecast.ts'
import type { ReviewEvent } from './model.ts'
import { durationLabel, MINUTE } from './memory.ts'

const scale = (v: number) => Math.round(v*100) + '%'
export function Forecast({ events, now }: { events: ReviewEvent[]; now: Date }) {
  const id = useId()
  const [days,setDays] = useState<WindowDays>(7)
  const [point,setPoint] = useState(sampleCount)
  const [help,setHelp] = useState(false)
  const rows = useMemo(()=>forecast(events,now.getTime(),days),[events,days,now])
  const chosen = rows[point]
  const min = rows[sampleCount].skipped > .62 ? .6 : 0
  const x = (i: number)=>40+340*i/sampleCount
  const y = (v: number)=>13+142*(1-v)/(1-min)
  const path = (key: 'studied'|'skipped')=>rows.map((r,i)=>(i?'L':'M')+x(i).toFixed(2)+' '+y(r[key]).toFixed(2)).join(' ')
  const time = (i: number)=>i ? durationLabel((rows[i].at-rows[0].at)/MINUTE)+'后' : '现在'
  const label = time(point)+'，按时复习预计回忆率 '+scale(chosen.studied)+'，不再复习 '+scale(chosen.skipped)
  const ticks = days===1?[0,24,48,72,96]:days===7?[0,1,3,5,7].map(i=>i*96/7):[0,10,20,30].map(i=>i*96/30)
  return <section className="panel forecast" aria-label="记忆曲线预测">
    <div className="forecast-title"><div><h2><ChartSpline size={21}/>记忆曲线
      <button className="read-icon" aria-label="查看曲线说明" aria-expanded={help} onClick={()=>setHelp(!help)}><CircleHelp size={17}/></button></h2>
      <p>{events.length ? '基于 '+events.length+' 张词卡最近一次评分的估算' : '示例 · 首次选择「确定记得」后的预测'}</p></div>
      <div className="reader-tabs" role="group" aria-label="预测范围"><NavLens active={days}/>{([1,7,30] as const).map(d=>
        <button key={d} aria-pressed={d===days} onClick={()=>{setDays(d);setPoint(sampleCount)}}>{d===1?'24 小时':d+' 天'}</button>)}</div>
    </div>
    {help && <p className="forecast-help">纵轴是模型估算的平均回忆率，横轴是从现在起的时间。绿色线假设到期时都能独立想起，已到期的卡片从现在开始复习。灰色虚线假设不再复习。估算无法代替实际测试，查看曲线不会改变复习计划。</p>}
    <div className="forecast-grid">
      <div className="forecast-figure">
        <svg viewBox="0 0 390 185" role="img" aria-label={label}>
          <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
            <stop stopColor="#289777" stopOpacity=".22"/><stop offset="1" stopColor="#289777" stopOpacity=".01"/>
          </linearGradient></defs>
          {[0,1,2,3,4].map(i=>{
            const v=1-i*(1-min)/4
            return <g key={i}><path d={'M40 '+y(v)+'H380'} stroke="#e4eae6" strokeDasharray={i===4?'':'3 3'}/>
              <text x="33" y={y(v)+4} textAnchor="end">{scale(v)}</text></g>
          })}
          {ticks.map((i,j)=><text key={j} x={x(i)} y={177} textAnchor={i===0?'start':i===sampleCount?'end':'middle'}>
            {!i?'现在':days===1?i/4+'h':Math.round(i*days/sampleCount)+'天'}</text>)}
          <path d={path('studied')+' L380 155 H40 Z'} fill={'url(#'+id+')'}/>
          <path d={path('studied')} fill="none" stroke="#16765f" strokeWidth={2.8} strokeLinejoin="round"/>
          <path d={path('skipped')} fill="none" stroke="#8191a1" strokeWidth={2.2} strokeDasharray="5 4"/>
          <path d={'M'+x(point)+' 12V155'} stroke="#447367" strokeDasharray="3 2"/>
          {(['skipped','studied'] as const).map(k=><circle key={k} cx={x(point)} cy={y(chosen[k])} r={4.8} fill={k==='studied'?'#14775e':'#8191a1'} stroke="white" strokeWidth={1.8}/>)}
        </svg>
        <input type="range" aria-label="查看预测时间" aria-valuetext={label} min={0} max={sampleCount} value={point} onChange={e=>setPoint(e.target.valueAsNumber)}/>
      </div>
      <div className="recall-summary"><h3>{time(point)} · 预计回忆率</h3>
        <div><span>按时复习并记得</span><strong>{scale(chosen.studied)}</strong></div>
        <div><span>不再复习</span><strong>{scale(chosen.skipped)}</strong></div>
        <p>{events.length?'拖动曲线，比较不同时间的预计回忆率。':'完成首次词卡评分后，这里会显示你的预测。'}</p>
      </div>
    </div>
  </section>
}
