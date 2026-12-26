import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, ChartSpline, Check, ChevronRight, FlipHorizontal2, Pencil, RotateCcw, Undo2, X } from 'lucide-react'
import { chapterLabel, embeddedSpeech, HandToggle, Listen, type Handedness } from './ui.tsx'
import { latestReviews, resolveItem, targetKey } from './model.ts'
import type { Book, Entry, Rating, ReviewEvent, Session, StudyItem } from './model.ts'
import { CurveDialog, useReviewClock } from './Curve.tsx'
import { Word } from './Word.tsx'
import { durationLabel, nextReview, whenLabel } from './memory.ts'
import { PadButton, usePad, type Pad } from './Touchpad.tsx'
import { resistedDrag, swipeCommit } from './gesture.ts'
import { KnownPeek, type KnownPeekInfo } from './KnownPeek.tsx'
import { prefetchPronunciations } from './audioCache.ts'

export function Landscape() {
  return <svg className="print-scene" viewBox="0 0 180 94" aria-hidden="true">
    <g fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
      <path d="M30 72a60 60 0 0 1 120 0" strokeWidth=".8"/>
      <path d="M34 72a56 56 0 0 1 112 0" strokeDasharray="1 3" strokeWidth=".7"/>
      <circle cx="95" cy="49" r="14.5" fill="#df9d39" stroke="none"/>
      {Array.from({length:17},(_,i)=><path d={i%2?'M95 31v-3':'M95 31v-6'} key={i} stroke="#c18a38" strokeWidth="1"
        transform={'rotate('+(-100+i*12.5)+' 95 49)'}/>)}
      <path d="M16 71 43 62 67 43 84 56 91 54 102 63 124 47 144 64 166 71" fill="#faf4dd"/>
      <path d="m43 62 24-19-10 17 8-4-3 8 12-8-7-13 17 13 7-2 11 9 22-16-6 15 9-5 10 7" strokeWidth="1"/>
      <path d="M17 71Q37 63 55 66T92 67Q130 56 162 71M29 74H151M41 78H92M100 78H139M55 82H72M81 82H128M70 86H111M83 90H97"/>
      {[24,31,39,48,133,141,149,155].map((x,i)=><path key={i} transform={'translate('+x+' 72) scale('+[.6,1,1.25,.75,.9,1.45,1,.65][i]+')'} fill="currentColor" stroke="none"
        d="M0 -21l-4 8h2l-4 6h3l-5 6H-1v2h2v-2h7L3-7h3l-4-6h2Z"/>)}
      <path d="M50 36q4-1 6 2 1-4 6-5m-1-6q3 0 4 2 1-3 4-3M126 31q3 0 5 3 0-4 4-5"/>
      <path d="m17 34 2 6 5 2-5 1-2 6-1-6-6-1 6-2zM159 28l1 4 4 1-4 1-1 4-1-4-4-1 4-1z" stroke="none" fill="#b68539"/>
    </g>
  </svg>
}

const options = [
  { id:'again', name:'需重学', icon:X, key:'3' },
  { id:'hard', name:'待强化', icon:FlipHorizontal2, key:'2' },
  { id:'known', name:'记得', icon:Check, key:'1' },
] as const

function fly(el: HTMLElement | null, rating: Rating) {
  if (!el || !el.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  document.querySelector('.flying-slip')?.remove()
  const to = document.querySelector<HTMLElement>('.pile-' + rating)
  if (!to) return
  const start = el.getBoundingClientRect()
  const end = to.getBoundingClientRect()
  const slip = document.createElement('div')
  slip.className = 'flying-slip pile-' + rating
  slip.setAttribute('aria-hidden','true')
  Object.assign(slip.style,{left:start.left+'px',top:start.top+'px',width:start.width+'px',height:start.height+'px'})
  document.body.appendChild(slip)
  const x = end.left + end.width/2 - start.left - start.width/2
  const y = end.top + end.height/2 - start.top - start.height/2
  const turn = rating==='again' ? -16 : rating==='known' ? 16 : 3
  const animation=slip.animate([
    {transform:'none',opacity:.82},
    {transform:'translate('+x*.55+'px,'+y*.3+'px) scale(.55) rotate('+turn+'deg)',opacity:.96,offset:.55},
    {transform:'translate('+x+'px,'+y+'px) scale(.08) rotate('+turn+'deg)',opacity:0}
  ],{duration:280,easing:'cubic-bezier(.3,.05,.28,1)'})
  animation.onfinish = animation.oncancel = () => slip.remove()
}

type Props = {
  pad: Pad
  hand: Handedness; setHand: (hand: Handedness) => void
  book: Book; item: StudyItem; session: Session; events: ReviewEvent[]; showMnemonic: boolean
  rate: (rating: Rating | 'continue', stay?: boolean) => void; undo: () => void
  edit: (bookId: string, entry: Entry) => void; openBook?: () => void
  knownPeek?: KnownPeekInfo | null
  onKnown?: (word: string, meaning: string) => void
  onKnownDealt?: () => void
  onReclaimKnown?: () => void
}

export function Cards({book,item,session,events,showMnemonic,rate,undo,edit,openBook,pad,hand,setHand,knownPeek,onKnown,onKnownDealt,onReclaimKnown}: Props) {
  const {entries,word,sense}=resolveItem(book,item)
  const now = useReviewClock()
  const [revealed,setRevealed]=useState(false)
  const [phonics,setPhonics]=useState(false)
  const [curve,setCurve]=useState(false)
  const [shift,setShift]=useState(0)
  const [audioNotice,setAudioNotice]=useState('')
  const card = useRef<HTMLDivElement>(null)
  const drag = useRef<{x:number;y:number;pointer:number;startedAt:number}|null>(null)
  const suppress = useRef(false)
  const committing = useRef(false)
  const knownTimer = useRef(0)
  const miss=!!session.viewingMiss
  const turned=miss||revealed
  const previous=latestReviews(events).get(targetKey(item.target))
  const totals={known:0,hard:0,again:0}
  for(const review of latestReviews(events.filter(e=>e.sessionId===session.id)).values()) totals[review.rating]++
  const prompt=sense?.examples.find(ex=>ex.en.trim())
  const answers=sense?[sense]:entries.flatMap(entry=>entry.senses.filter(s=>s.origin==='book'||session.includeSupplements))
  const multiple=answers.length>1
  const meaning=answers.map(a=>a.zh||a.en).filter(Boolean).join('；')||'—'
  const isLast=session.position===session.items.length-1
  const header = [...new Set(entries.map(e=>chapterLabel(e.chapter)))].join(' / ')
  const place = String(session.position+1).padStart(3,'0')
  const progress=(session.position+(miss?1:0))/session.items.length
  function flip(){
    if(committing.current)return
    if (!miss) setRevealed(value=>!value)
  }
  function choose(choice: Rating){
    if(miss||committing.current) return
    if(choice==='hard' && !turned){flip();return}
    if(choice==='again' && !turned){rate('again',true);return}
    if(choice==='known' && onKnown){
      committing.current=true
      const begin=()=>onKnown(word,meaning)
      if(!turned && !window.matchMedia('(prefers-reduced-motion: reduce)').matches){
        setRevealed(true)
        knownTimer.current=window.setTimeout(begin,450)
      } else begin()
      return
    }
    fly(card.current,choice)
    rate(choice)
  }
  function advance(){
    if(miss){fly(card.current,'again');rate('continue')}
  }
  function goBack(){
    if(committing.current)return
    document.querySelector('.flying-slip')?.remove()
    if(miss) setRevealed(false)
    undo()
  }
  useEffect(()=>{
    const key=(event:KeyboardEvent)=>{
      if(event.repeat || event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open]'))return
      const target=event.target instanceof Element?event.target:null
      if(target?.closest('input, select, textarea, [contenteditable]'))return
      if(event.key==='Escape'){ window.location.hash='/'; return }
      if(event.key==='Backspace' && session.undo){event.preventDefault();goBack();return}
      if(event.code==='Space'|| event.key==='Enter'){
        if(target?.closest('a,button,summary'))return
        event.preventDefault()
        if(miss)advance()
        else flip()
      }else if(!miss){
        if(event.key==='1'||event.key==='ArrowRight')choose('known')
        if(event.key==='2'){if(turned)choose('hard');else flip()}
        if(event.key==='3'||event.key==='ArrowLeft')choose('again')
      }else if(event.key==='ArrowRight') advance()
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  })
  useEffect(()=>{
    if(!audioNotice)return
    const timer=window.setTimeout(()=>setAudioNotice(''),4500)
    return ()=>window.clearTimeout(timer)
  },[audioNotice])
  useEffect(()=>()=>window.clearTimeout(knownTimer.current),[])
  useEffect(()=>{
    if(embeddedSpeech()||navigator.onLine===false)return
    const ahead=[session.position,session.position+1,session.position+2,session.position+3]
      .map(index=>session.items[index]).filter(Boolean).map(next=>resolveItem(book,next).word)
    prefetchPronunciations(ahead)
  },[book,session.id,session.position,session.items])
  useEffect(()=>{
    if(!knownPeek?.fresh)return
    const finish=()=>{ onKnownDealt?.(); rate('known') }
    const hand=card.current
    const target=document.querySelector<HTMLElement>('.known-peek')
    if(!hand||!target||!hand.animate||window.matchMedia('(prefers-reduced-motion: reduce)').matches){finish();return}
    const from=hand.getBoundingClientRect(),to=target.getBoundingClientRect()
    if(from.width<1||from.height<1||to.width<1||to.height<1){finish();return}
    const dx=to.left+to.width/2-(from.left+from.width/2),dy=to.top+to.height/2-(from.top+from.height/2)
    const sx=to.width/from.width,sy=to.height/from.height
    let done=false
    const animation=hand.animate([
      {transform:'translate(0px, 0px) scale(1, 1) rotate(0deg)',offset:0},
      {transform:`translate(${dx*.58}px, ${dy*.16}px) scale(${sx+(1-sx)*.52}, ${sy+(1-sy)*.52}) rotate(5deg)`,offset:.55},
      {transform:`translate(${dx}px, ${dy}px) scale(${sx}, ${sy}) rotate(0deg)`,offset:1},
    ],{duration:560,easing:'cubic-bezier(.22,.72,.2,1)',fill:'forwards'})
    animation.onfinish=()=>{done=true;finish()}
    return ()=>{if(!done){animation.onfinish=null;animation.cancel()}}
  },[knownPeek?.id,knownPeek?.fresh])
  function swipe(left:boolean) {
    if(miss)advance()
    else if(left)choose('again')
    else choose(turned?'hard':'known')
  }
  usePad(pad,swipe,setShift,()=>!!drag.current)
  function pointerEnd(event:PointerEvent<HTMLDivElement>){
    const start=drag.current
    if(!start || event.pointerId!==start.pointer)return
    drag.current=null
    setShift(0)
    const dx=event.clientX-start.x
    const dy=event.clientY-start.y
    suppress.current=Math.abs(dx)>6||Math.abs(dy)>6
    if(!swipeCommit(dx,dy,event.currentTarget.clientWidth,performance.now()-start.startedAt))return
    swipe(dx<0)
  }
  const slide = shift ? shift < 0 ? 'left' : 'right' : ''
  const hint = miss?'下一张':shift<0?turned?'记错了':'不记得':turned?'待强化':'确定记得'
  const interval=(id:Rating)=>durationLabel(nextReview(previous,id,now.getTime()).minutes)
  const extraQueued = session.undo?.insertedAt
  const answerClick = () => { if(!miss)flip() }
  return <div className={'table-view hand-'+hand+(knownPeek?' has-peek':'')}>
    <div className="table-top">
      <div className="table-exit"><a href="#/" aria-label="退出学习" title="保留进度并回到主页"><ArrowLeft size={17}/>退出</a>
        <div><h1>{session.title}</h1><span>{prompt?'例句提示':'只看单词'} · {header}</span></div>
      </div>
      <div className="deck-progress">
        <div role="progressbar" aria-label="本轮进度" aria-valuemin={0} aria-valuemax={session.items.length} aria-valuenow={session.position+(miss?1:0)}>
          <i style={{width:progress*100+'%'}}/></div>
        <span>{session.position+1} / {session.items.length}</span>
        <HandToggle hand={hand} onChange={setHand}/>
      </div>
      <div className="table-options">
        <button type="button" onClick={()=>setCurve(true)} aria-label="记忆曲线" title="记忆曲线"><ChartSpline size={18}/><span>记忆曲线</span></button>
        {openBook&&<button onClick={openBook} aria-label="切换书本" title="切换书本"><BookOpen size={18}/><span>切换书本</span></button>}
        <button disabled={!session.undo} aria-label="撤销" title="撤销上次评分" onClick={goBack}><Undo2 size={18}/><span>撤销</span></button>
      </div>
    </div>
    <div className="felt">
      <div className="piles" aria-label="本轮分堆">
        {options.map(({id,name,icon:Icon})=><span key={id} className={'pile pile-'+id}><i><Icon size={12} strokeWidth={2.5}/></i>{name}<b>{totals[id]}</b></span>)}
      </div>
      {knownPeek&&<KnownPeek peek={knownPeek} onUndo={()=>onReclaimKnown?.()}/>}
      <div className="stack">
        <div className="sleeve saffron" aria-hidden="true"/><div className="sleeve pine" aria-hidden="true"/>
        <div className={'hand '+slide} ref={card} style={{'--drag':shift+'px','--tilt':shift*.068+'deg'} as CSSProperties}
          onPointerDown={e=>{
            suppress.current=false
            if(committing.current || !e.isPrimary || e.button!==0 || (e.target as Element).closest('button,a,summary,details'))return
            drag.current={x:e.clientX,y:e.clientY,pointer:e.pointerId,startedAt:performance.now()}
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={e=>{
            if(!drag.current || e.pointerId!==drag.current.pointer)return
            const dx=e.clientX-drag.current.x
            const dy=e.clientY-drag.current.y
            if(Math.abs(dx)<Math.abs(dy) && Math.abs(dy)>12){drag.current=null;suppress.current=true;setShift(0);return}
            setShift(resistedDrag(dx,108))
          }}
          onPointerCancel={()=>{drag.current=null;suppress.current=true;setShift(0)}}
          onPointerUp={pointerEnd}
          onClick={event=>{
            if((event.target as Element).closest('button,a,summary,details'))return
            if(!suppress.current)answerClick()
            suppress.current=false
          }}>
          <div className={'turner'+(turned?' turned':'')}>
            <div className="flashcard question" inert={turned}>
              <div className="stamp-row"><span>№ {place}</span><i>✦</i></div>
              <div className="paper-center">
                <Landscape/>
                <Word className="face-word" text={word} min={21}/>
                {multiple&&<span className="sense-count">共 {answers.length} 个义项</span>}
                {prompt&&<div className="prompt-line"><p lang="en">{prompt.en}</p><Listen text={prompt.en} label="朗读例句" notify={setAudioNotice}/></div>}
              </div>
              <button className="flip-mark" onClick={flip}><FlipHorizontal2 size={16}/>点按翻面</button>
            </div>
            <div className="flashcard solution" inert={!turned}>
              {turned&&<>
                <div className="stamp-row"><span>{miss?'需重学':'核对答案'}</span>
                  <button className="icon-button" aria-label="校对词条" title="校对词条" onClick={()=>edit(book.id,entries[0])}><Pencil size={17}/></button>
                </div>
                <div className="answer-center">
                  <div className="word-speech"><Word className="face-word" text={word}/><Listen text={word} label="朗读词头" notify={setAudioNotice} preload/></div>
                  {answers.map((a,index)=><div key={a.id} className={'card-answer'+(multiple?' multiple':'')}>
                    {multiple&&<div className="card-sense-head"><b className="card-sense-number">{index+1}</b>{a.origin==='supplement'&&<span className="card-sense-origin">补充</span>}</div>}
                    {a.ipa&&<span className="ipa">/{a.ipa}/</span>}
                    <strong>{a.pos&&<em>{a.pos} </em>}{a.zh||a.en||'释义待补充'}</strong>
                    {a.examples.slice(0,1).map(ex=><div className="ex-lines" key={ex.en}><div><p lang="en">{ex.en}</p>
                      <Listen text={ex.en} label="朗读例句" notify={setAudioNotice}/></div>{ex.zh&&<p>{ex.zh}</p>}</div>)}
                    {showMnemonic && a.mnemonic && <p className="ink-note">助记 · {a.mnemonic}</p>}
                    {showMnemonic && phonics && a.soundHint && <p className="ink-note">近音 · {a.soundHint}（仅供联想）</p>}
                  </div>)}
                </div>
                <div className="card-foot">
                  {showMnemonic&&answers.some(a=>a.soundHint)&&<button onClick={()=>setPhonics(!phonics)}>{phonics?'收起谐音':'查看谐音'}</button>}
                  {!miss&&<button onClick={flip}><FlipHorizontal2 size={14}/>回到正面</button>}
                </div>
              </>}
            </div>
          </div>
          {Math.abs(shift)>22 && <div className="ink-stamp">{hint}</div>}
        </div>
        {!turned&&<Listen text={word} label="朗读词头" className="thumb-listen" notify={setAudioNotice} preload/>}
        {audioNotice&&<div className="audio-notice" role="status">{audioNotice}</div>}
      </div>
      <div className="commands">
        {miss?<div className="miss-note">
          <div role="status"><strong>已放入需重学</strong>
            <span>{extraQueued!=null?'本轮再练一次 · ':''}{previous&&whenLabel(previous.dueAt,now)} 复习</span></div>
          <button onClick={goBack}><RotateCcw size={16}/>重选</button>
          <button onClick={advance} className="move-on">{isLast?'完成本轮':'下一张'}<ChevronRight size={19}/></button>
        </div>:<div className="rating-controls">
          {options.map(({id,key,icon:Icon})=>{
            const name=id==='again'?(turned?'记错了':'不记得'):id==='known'?'确定记得':turned?'核对后正确':'翻面核对'
            return <button className={'rate-button '+id} key={name} aria-label={name} onClick={()=>choose(id)}>
              <span className="rate-icon"><Icon size={20}/></span>
              <span className="rate-copy"><b>{name}</b><small>{id==='hard'&&!turned?'暂不评分':interval(id)+'后复习'}</small></span>
              <kbd>{key}</kbd>
            </button>
          })}
        </div>}
        <div className="deck-guide">{miss?<><span className="desk-tip">{pad.mode === 'off'?'空格继续':'双指横滑继续'}</span><span className="touch-tip">先看清答案，再继续</span></>:<>
          <span><ArrowLeft size={14}/>{turned?'记错了':'不记得'}</span>
          <span className="desk-tip"><kbd>空格</kbd> 翻面</span>
          <span className="touch-tip">点按翻面</span>
          <span>{turned?'核对后正确':'确定记得'}<ArrowRight size={14}/></span>
        </>}<PadButton pad={pad}/></div>
      </div>
    </div>
    {curve&&<CurveDialog word={word} target={item.target} events={events} close={()=>setCurve(false)}/>}
  </div>
}
