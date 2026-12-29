import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, RotateCcw, Undo2, WalletCards } from 'lucide-react'
import { GlassButton, GlassLink } from './GlassControls.tsx'
import { Dialog } from './ui.tsx'
import { ratingLabels, startReview, unfinishedSessions, type Data, type Session } from './model.ts'
import { useReviewClock } from './Curve.tsx'
import { roundActions } from './round.ts'
import { readSessionTime } from './studyTime.ts'

type Props = {data:Data; session: Session; start:(session:Session)=>void; back: string; openCards?: () => void; undo: () => void}
export function Finish({ data, session, back, openCards, undo, start }:Props) {
  const practice = back.startsWith('#/practice/')
  const now = useReviewClock()
  const report = useMemo(()=>session.mode==='cards' ? roundActions(data,session,now) : null,[data,session,now])
  const [seconds,setSeconds]=useState(0)
  // The foreground timer flushes when the last card is rated.
  useEffect(()=>{setSeconds(readSessionTime(session.id))},[session.id])
  const [confirm,setConfirm] = useState(false)
  const mistakes=unfinishedSessions(data).find(s=>s.purpose==='mistakes')
  function retry() {
    if (!report?.retry.length) return
    start({...startReview(report.retry.map(row=>row.item),'本轮错词复练'),purpose:'mistakes'})
  }
  return <section className="panel finish">
    <span className="empty-icon"><CheckCircle2 size={28}/></span>
    <h2>{!report ? '这一组词读完了' : practice ? '这轮练习已完成' : '这轮卡片已完成'}</h2>
    <p>{report ? '已为 '+report.total+' 张卡片安排下次复习' : '已浏览 '+session.items.length+' 个词，可以用卡片检查回忆情况'}
      {!!seconds && <> <span className="round-time">本机用时 {seconds>=60 && Math.floor(seconds/60)+' 分 '}{seconds%60} 秒</span></>}</p>
    {report && <>
      <div className="round-metrics">
        <div><b>{report.rate===null?'—':report.rate+'%'}</b>首次独立答对率</div>
        <div><b>{report.tomorrow} 张</b>明日到期 · 全部词书</div>
      </div>
      <div className="finish-stats" aria-label="各卡片最后一次评分">{(['known','hard','again'] as const).map((rating) =>
        <div key={rating} className={rating}><strong>{report.counts[rating]}</strong><span>{ratingLabels[rating]}</span></div>)}</div>
      {!!report.retry.length && <div className="round-missed">
        <details><summary>本轮曾答错 {report.retry.length} 张</summary>
          <div>{report.retry.map(({item,word},index)=><span key={index} title={data.books.find(b=>b.id===item.target.bookId)?.title} lang="en">{word}</span>)}</div>
        </details>
        <GlassButton className="button secondary compact" onClick={()=>mistakes ? setConfirm(true) : retry()}><RotateCcw size={16}/>再练本轮错词</GlassButton>
      </div>}
      <p className="hint">首次独立答对率按每张卡第一次评分计算。分组按最后一次评分统计。</p>
    </>}
    <div className="actions">
      {!report && openCards ? <GlassButton className="button primary" onClick={openCards}><WalletCards size={18}/>开始卡片检验</GlassButton>
        : report?.parked ? <GlassButton className="button primary" onClick={()=>start(report.parked!)}>继续上次复习</GlassButton>
        : report?.nextCount ? <GlassButton className="button primary" onClick={()=>start(report.review())}>继续复习 {report.nextCount} 张</GlassButton>
        : <GlassLink className="button primary" href="#/review">查看复习</GlassLink>}
      <GlassLink className="button secondary" href="#/">回到主页</GlassLink>
      {(practice || session.scope) && <GlassLink className="button secondary" href={back}>{practice?'返回专项练习':'返回词书'}</GlassLink>}
      {report && session.undo && <button className="text-link" onClick={undo}><Undo2 size={16}/>撤销上一题</button>}
    </div>
    {confirm && mistakes && <Dialog title="开始新一轮错词练习？" onClose={()=>setConfirm(false)}>
      <div className="dialog-body"><p>还有 {mistakes.items.length-mistakes.position} 张错词卡未完成。开始新一轮会替换上次的错词队列，评分记录保留。</p></div>
      <div className="dialog-actions"><GlassButton className="button secondary" onClick={()=>start(mistakes)}>继续上次</GlassButton>
        <GlassButton className="button primary" onClick={retry}>开始新一轮</GlassButton></div>
    </Dialog>}
  </section>
}
