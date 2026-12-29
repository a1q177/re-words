import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, ChevronRight, Pause, Play, RotateCcw, X } from 'lucide-react'
import { GlassButton } from './GlassControls.tsx'
import { StarButton } from './WordActions.tsx'
import { Listen } from './ui.tsx'
import { ratingLabels, type Data, type Entry, type Rating, type Session } from './model.ts'
import { exerciseLabels } from './practice.ts'
import { rapidSeconds, type choiceQuestion, type ChoiceMode } from './quiz.ts'

export type QuizProps={data:Data;session:Session;rate:(r:Rating)=>void;undo:()=>void}

export function QuizHeader({session}:{session:Session}) {
  return <>
    <div className="section-head">
      <a href={'#/practice/'+session.purpose} className="text-link"><ArrowLeft size={16}/>退出练习</a>
      <span>{session.position+1} / {session.items.length}</span>
    </div>
    <div className="progress-track"><span style={{width:100*(session.position+1)/session.items.length+'%'}}/></div>
  </>
}

// A timeout reveals the answer. Only the learner's confirmation records a grade.
function useCountdown(active:boolean) {
  const [paused,pause]=useState(false)
  const [seconds,setSeconds]=useState(rapidSeconds)
  const remaining=useRef(rapidSeconds*1000)
  const running=active && !paused && seconds>0
  useEffect(()=>{
    if (!running) return
    const until=performance.now()+remaining.current
    function tick() {
      if (document.hidden || document.querySelector('dialog[open]')) {
        pause(true)
        return
      }
      setSeconds(Math.max(0,Math.ceil((until-performance.now())/1000)))
    }
    tick()
    const timer=window.setInterval(tick,100)
    document.addEventListener('visibilitychange',tick)
    return ()=>{
      remaining.current=Math.max(0,until-performance.now())
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange',tick)
    }
  },[running])
  return {seconds,paused,pause}
}

type Props = QuizProps & {
  entries:Entry[]; mode:ChoiceMode; question:NonNullable<ReturnType<typeof choiceQuestion>>
}
export function ChoiceQuiz({session,entries,mode,question,rate,undo}:Props) {
  const {answer,options}=question
  const [selected,select]=useState<string>()
  const [uncertain,setUncertain]=useState(false)
  const timed=mode==='rapid'
  const {seconds,paused,pause}=useCountdown(timed && selected===undefined)
  const expired=timed && seconds===0 && selected===undefined
  const checked=selected!==undefined || expired
  const correct=selected===answer.key
  const rating=correct ? uncertain?'hard':'known' : 'again'
  const toEnglish=mode==='zhEn'||mode==='confusable'
  const item=session.items[session.position]
  const last=session.position===session.items.length-1
  const next=useRef<HTMLButtonElement>(null)
  useEffect(()=>{
    if (checked) {
      next.current?.focus({preventScroll:true})
      next.current?.scrollIntoView({block:'nearest'})
    }
  },[checked])
  useEffect(()=>{
    function choose(e:KeyboardEvent) {
      if (checked || paused || e.defaultPrevented || e.repeat || e.ctrlKey || e.altKey || e.metaKey ||
          document.querySelector('dialog[open]') || (e.target instanceof Element && e.target.closest('input,select,textarea,[contenteditable]'))) return
      if (/^[1-4]$/.test(e.key)) {
        const option=options[Number(e.key)-1]
        if (option) select(option.key)
      }
    }
    window.addEventListener('keydown',choose)
    return ()=>window.removeEventListener('keydown',choose)
  },[options,checked,paused])
  return <section className="writing panel choice-quiz">
    <QuizHeader session={session}/>
    <div className="quiz-title">
      <h1>{exerciseLabels[mode]}</h1>
      {timed && !checked && <button type="button" className="text-link" onClick={()=>pause(!paused)}>
        {paused?<Play size={16}/>:<Pause size={16}/>}{paused?'继续':'暂停'} · {seconds} 秒
      </button>}
    </div>
    {paused && !checked ? <p className="quiz-paused">已暂停，点击「继续」接着答题。</p> : <>
      <div className={'quiz-prompt'+(toEnglish?'':' english')}>
        <strong lang={toEnglish?'zh-CN':'en'}>{toEnglish?answer.meaning:answer.word}</strong>
        {!toEnglish && <Listen text={answer.word} label="朗读题目"/>}
      </div>
      <div className="quiz-options" role="group" aria-label={toEnglish?'选出对应的英文':'选出正确的中文释义'}>
        {options.map((option,i)=>{
          const right=checked && option.key===answer.key
          const wrong=checked && !right && option.key===selected
          return <button type="button" key={option.key} disabled={checked} onClick={()=>select(option.key)}
            className={right?'right':wrong?'wrong':''}>
            <span className="quiz-index">{right?<Check size={16} aria-label="正确"/>:wrong?<X size={16} aria-label="错误"/>:i+1}</span>
            <span lang={toEnglish?'en':'zh-CN'}>{toEnglish?option.word:option.meaning}</span>
            {checked && mode==='confusable' && <small>{option.meaning}</small>}
          </button>
        })}
      </div>
      {checked ? <>
        <div className="writing-answer" role="status">
          <b>{expired?'时间到':correct?'回答正确':selected?'选错了':'正确答案'}</b>
          <div className="listen-row"><strong lang="en">{answer.word}</strong>
            <Listen text={answer.word} label="朗读答案"/><StarButton bookId={item.target.bookId} entry={entries.find(e=>e.mark?.star) ?? entries[0]}/>
          </div>
          <p>{answer.meaning}</p>
          {correct && <label className="check quiz-unsure"><input type="checkbox" checked={uncertain} onChange={e=>setUncertain(e.target.checked)}/>这次是猜对的</label>}
          <p>确认后记为「{ratingLabels[rating]}」。</p>
        </div>
        <button ref={next} className="button primary quiz-next" onClick={()=>rate(rating)}>{last?'完成练习':'记分并继续'}<ChevronRight size={16}/></button>
      </> : <GlassButton className="button secondary" onClick={()=>select('')}>不记得，查看答案</GlassButton>}
    </>}
    {session.undo && <button className="text-link" onClick={undo}><RotateCcw size={14}/>撤销上一题</button>}
  </section>
}
