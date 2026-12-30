import { CardThemeButton, ThemeDialog } from './CardThemePicker.tsx'
import { DeckMenu } from './DeckMenu.tsx'
import { createPortal } from 'react-dom'
import { CardArt } from './CardArt.tsx'
import { useCardGlass, useGlassPalette } from './GlassEffects.tsx'
import { GlassButton, GlassLink, lazyGlass } from './GlassControls.tsx'
import { readCardTheme, type CardTheme } from './cardThemes.ts'
import { ExampleText, StarButton } from './WordActions.tsx'
import { LookupButton } from './Lookup.tsx'
import { memo, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent } from 'react'
import { ArrowLeft, BookOpen, Check, ChevronDown, ChevronRight, FlipHorizontal2, Maximize2, Minimize2, Palette, Pencil, RotateCcw, Shuffle, SlidersHorizontal, X } from 'lucide-react'
import { chapterLabel, embeddedSpeech, HandToggle, Listen, type Handedness } from './ui.tsx'
import { targetKey } from './model.ts'
import { ratingForDirection, summarizeCard, swipeLabel, type createCardLookup } from './cardDeck.ts'
import { PhoneOptions } from './PhoneOptions.tsx'
import { readDeckOptions } from './deckOptions.ts'
import type { Entry, Rating, ReviewEvent, Session, StudyItem } from './model.ts'
import { useReviewClock } from './Curve.tsx'
import { Word } from './Word.tsx'
import { durationLabel, nextReview, whenLabel } from './memory.ts'
import { PadButton, usePad, type Pad } from './Touchpad.tsx'
import { isSwipeControl, resistedDrag } from './gesture.ts'
import { SwipeEdges, useCardSwipe } from './CardSwipe.tsx'
import { KnownPeek, type KnownPeekInfo } from './KnownPeek.tsx'
import { prefetchPronunciations } from './audioCache.ts'
import { PICK_UP_THRESHOLD, pickerKnobOffset, pickerSpeed, pickerTarget, pickerWindow } from './picker.ts'

const PickerGlass=lazyGlass(()=>import('./PickerGlass.tsx').then(m=>m.PickerGlass))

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

// Front-only preview used while the picker is fanning the remaining queue.
// It has no audio controls or buttons; only text that already exists on the real card.
const PickerPreview = memo(function PickerPreview({lookup,item,includeSupplements,place,relearn,theme}:{
  theme:CardTheme
  lookup:ReturnType<typeof createCardLookup>;item:StudyItem;includeSupplements:boolean;place:number;relearn:boolean
}) {
  const {sense,word,entries}=lookup(item)
  const prompt=sense?.examples.find(ex=>ex.en.trim())
  const answers=sense?[sense]:entries.flatMap(entry=>entry.senses.filter(s=>s.origin==='book'||includeSupplements))
  return <div className={'flashcard question picker-card'+(relearn?' relearning':'')}>
    <div className="stamp-row"><span>{relearn&&<span className="relearn-mark">再看</span>}№ {String(place).padStart(3,'0')}</span><i>✦</i></div>
    <div className="paper-center" data-long={word.length>22}>
      <CardArt theme={theme}/>
      <Word className="face-word" text={word} min={21}/>
      {answers.length>1&&<span className="sense-count">共 {answers.length} 个义项</span>}
      {prompt&&<div className="prompt-line"><p lang="en">{prompt.en}</p></div>}
    </div>
  </div>
})

type Props = {
  pad: Pad
  hand: Handedness; setHand: (hand: Handedness) => void
  lookup: ReturnType<typeof createCardLookup>; item: StudyItem; session: Session; events: ReviewEvent[]; showMnemonic: boolean
  rate: (rating: Rating | 'continue', stay?: boolean) => void; undo: () => void
  edit: (bookId: string, entry: Entry) => void; openBook?: () => void
  knownPeek?: KnownPeekInfo | null
  onKnown?: (word: string, meaning: string) => void
  onKnownDealt?: () => void
  pick: (position: number, index: number) => void
  shuffle: () => void
}

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null
  webkitFullscreenEnabled?: boolean
  webkitExitFullscreen?: () => Promise<void> | void
}
type FullscreenRoot = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void }
type PickDrag = { pointer:number; startX:number; startY:number; dx:number; dy:number; cursor:number; maxKnob:number; updated:number }

export function Cards({lookup,item,session,events,showMnemonic,rate,undo,edit,openBook,pad,hand,setHand,knownPeek,onKnown,onKnownDealt,pick,shuffle}: Props) {
  const {entries,word,sense}=lookup(item)
  const answerArea=useRef<HTMLDivElement>(null)
  const [more,setMore]=useState(false)
  const now = useReviewClock()
  const [revealed,setRevealed]=useState(false)
  const [phonics,setPhonics]=useState(false)
  const [dragSide,setDragSide]=useState<'left'|'right'|null>(null)
  const [dragHint,setDragHint]=useState<'left'|'right'|null>(null)
  const [fullscreen,setFullscreen]=useState(false)
  const [device,setDevice]=useState(readDeckOptions)
  const [theme,setTheme]=useState(readCardTheme)
  const [themeOpen,setThemeOpen]=useState(false)
  const [customize,setCustomize]=useState(false)
  const reverse = device.grading==='reverse'
  const [audioNotice,setAudioNotice]=useState('')
  const [picker,setPicker]=useState<{dx:number;dy:number;cursor:number;maxKnob:number}|null>(null)
  const card = useRef<HTMLDivElement>(null)
  const pickTrack = useRef<HTMLDivElement>(null)
  const pickDrag = useRef<PickDrag | null>(null)
  const committing = useRef(false)
  const miss=!!session.viewingMiss
  const turned=miss||revealed
  const {previous,roundReviews,totals}=useMemo(
    ()=>summarizeCard(events,session.id,item.target), [events,session.id,item.target]
  )
  const undoWord=session.undo&&!miss&&!knownPeek&&session.items[session.undo.position]
    ?lookup(session.items[session.undo.position]).word:''
  const relearning=!miss && roundReviews.get(targetKey(item.target))?.rating==='again'
  const remaining=useMemo(()=>session.items.slice(session.position),[session.items,session.position])
  const picking=!!picker
  const glass=useCardGlass(theme,picking)
  const palette=useGlassPalette()
  const pickX=picker?pickerKnobOffset(picker.dx,picker.maxKnob):0
  // Stop below the confirmation hint, even if the finger keeps moving up.
  const pickY=picker?20*Math.max(-1,Math.min(0,picker.dy/PICK_UP_THRESHOLD)):0
  const pickAvailable=!miss && !knownPeek?.fresh && !committing.current && remaining.length>1
  function advancePick(start:PickDrag, now:number) {
    const elapsed=Math.min(64,Math.max(0,now-start.updated))
    start.updated=now
    const velocity=pickerSpeed(start.dx,start.maxKnob,start.dy)
    if(velocity)start.cursor=Math.max(0,Math.min(remaining.length-1,start.cursor+velocity*elapsed/1000))
    return start.cursor
  }
  const pickIndex=picker?pickerTarget(remaining.length,picker.cursor):0
  const pickWord=picker&&remaining[pickIndex]?lookup(remaining[pickIndex]).word:''
  const pickArmed=!!picker&&picker.dy<=-PICK_UP_THRESHOLD
  const pickVelocity=picker?pickerSpeed(picker.dx,picker.maxKnob,picker.dy):0
  const pickAtStart=!!picker&&picker.cursor<=1e-6&&pickVelocity<0
  const pickAtEnd=!!picker&&picker.cursor>=remaining.length-1-1e-6&&pickVelocity>0
  const prompt=sense?.examples.find(ex=>ex.en.trim())
  const answers=sense?[sense]:entries.flatMap(entry=>entry.senses.filter(s=>s.origin==='book'||session.includeSupplements))
  const multiple=answers.length>1
  const meaning=answers.map(a=>a.zh||a.en).filter(Boolean).join('；')||'—'
  const isLast=session.position===session.items.length-1
  const header = [...new Set(entries.map(e=>chapterLabel(e.chapter)))].join(' / ')
  const titleBreak = session.purpose==='daily' ? session.title.indexOf(' · ') : -1
  const place = String(session.position+1).padStart(3,'0')
  const progress=(session.position+(miss?1:0))/session.items.length
  function flip(){
    if(committing.current||picking)return
    if (!miss) setRevealed(value=>!value)
  }
  // Drag updates go straight to CSS variables (no React render per pointer move).
  // Only the side class and the threshold stamp need a state change.
  function applyShift(value:number){
    const node=card.current
    if(node){
      node.style.setProperty('--drag',value+'px')
      node.style.setProperty('--tilt',value*.068+'deg')
    }
    const side=value===0?null:value<0?'left':'right'
    const hint=Math.abs(value)>14?side:null
    setDragSide(previous=>previous===side?previous:side)
    setDragHint(previous=>previous===hint?previous:hint)
  }
  // Use spare space around the stack before asking for a vertical swipe.
  // Never toggle the compact layout in response to its own resize.
  useLayoutEffect(()=>{
    const area=answerArea.current
    const table=area?.closest<HTMLElement>('.table-view')
    if(!turned || !area || !table)return
    const fit=()=>{
      table.removeAttribute('data-long-answer')
      if(area.scrollHeight>area.clientHeight+2) table.setAttribute('data-long-answer','')
    }
    fit()
    window.addEventListener('resize',fit)
    return ()=>{
      window.removeEventListener('resize',fit)
      table.removeAttribute('data-long-answer')
    }
  },[turned,entries,picking,phonics,theme,device])
  // Keep the rating buttons within reach when the answer has many meanings.
  useEffect(()=>{
    const area=answerArea.current
    if(!area||!turned){setMore(false);return}
    const update=()=>{
      area.classList.toggle('has-content-above',area.scrollTop>2)
      setMore(area.scrollTop+area.clientHeight+2<area.scrollHeight)
    }
    const resize=new ResizeObserver(update)
    resize.observe(area)
    for(const child of area.children)resize.observe(child)
    area.addEventListener('scroll',update,{passive:true})
    update()
    return ()=>{resize.disconnect();area.removeEventListener('scroll',update)}
  },[turned,picking,entries,phonics,theme])
  // A hint can appear below the fold on a multi-sense card. Reveal the closest
  // one inside the card without moving the rating buttons or the page.
  useEffect(()=>{
    const area=answerArea.current
    if(!area||!phonics)return
    const hints=[...area.querySelectorAll<HTMLElement>('.sound-hint')]
    const hint=hints.find(node=>node.offsetTop+node.offsetHeight>area.scrollTop)??hints[hints.length-1]
    if(!hint)return
    const bottom=hint.offsetTop+hint.offsetHeight+12
    const shift=hint.offsetTop<area.scrollTop?hint.offsetTop-area.scrollTop-8:Math.max(0,bottom-area.scrollTop-area.clientHeight)
    if(shift)area.scrollBy({top:shift,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})
  },[phonics])
  function scrollAnswer(){
    const area=answerArea.current
    if(!area)return
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches
    area.scrollBy({top:area.clientHeight*.8,behavior:reduced?'auto':'smooth'})
  }
  async function toggleFullscreen(){
    const doc=document as FullscreenDocument
    const root=doc.documentElement as FullscreenRoot
    try {
      if(doc.fullscreenElement||doc.webkitFullscreenElement){
        if(doc.exitFullscreen)await doc.exitFullscreen()
        else await doc.webkitExitFullscreen?.()
      }else if(root.requestFullscreen)await root.requestFullscreen()
      else if(root.webkitRequestFullscreen)await root.webkitRequestFullscreen()
    }catch{
      setAudioNotice('浏览器暂时没有进入全屏，请再试一次，或检查全屏权限。')
    }
  }
  function choose(choice: Rating){
    if(miss||committing.current||picking) return
    if(choice==='hard' && !turned){flip();return}
    if(choice==='again' && !turned){rate('again',true);return}
    if(choice==='known' && onKnown){
      committing.current=true
      if(!turned)setRevealed(true)
      onKnown(word,meaning)
      return
    }
    fly(card.current,choice)
    rate(choice)
  }
  function advance(){
    if(miss&&!picking){fly(card.current,'again');rate('continue')}
  }
  function goBack(){
    if(picking)return
    committing.current=false
    document.querySelector('.flying-slip')?.remove()
    if(miss||knownPeek?.fresh) setRevealed(false)
    undo()
  }
  useEffect(()=>{
    const key=(event:KeyboardEvent)=>{
      if(event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open]'))return
      const target=event.target instanceof Element?event.target:null
      if(target?.closest('input, select, textarea, [contenteditable]'))return
      if(picking){
        if(event.key==='Escape'){event.preventDefault();cancelPick()}
        return
      }
      if(event.key==='Escape'){ window.location.hash='/'; return }
      if(event.key==='Backspace' && session.undo){event.preventDefault();goBack();return}
      if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
        event.preventDefault()
        swipe(event.key==='ArrowLeft')
        return
      }
      if(event.code==='Space'|| event.key==='Enter'){
        if(target?.closest('a,button,summary'))return
        event.preventDefault()
        if(miss)advance()
        else flip()
      }else if(!miss){
        if(event.key==='1')choose('known')
        if(event.key==='2'){if(turned)choose('hard');else flip()}
        if(event.key==='3')choose('again')
      }
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  })
  useEffect(()=>{
    if(!audioNotice)return
    const timer=window.setTimeout(()=>setAudioNotice(''),4500)
    return ()=>window.clearTimeout(timer)
  },[audioNotice])
  useEffect(()=>{
    const doc=document as FullscreenDocument
    const update=()=>setFullscreen(Boolean(doc.fullscreenElement||doc.webkitFullscreenElement))
    update()
    doc.addEventListener('fullscreenchange',update)
    doc.addEventListener('webkitfullscreenchange',update)
    return ()=>{
      doc.removeEventListener('fullscreenchange',update)
      doc.removeEventListener('webkitfullscreenchange',update)
    }
  },[])
  useEffect(()=>{
    if(embeddedSpeech()||navigator.onLine===false)return
    const ahead=[session.position,session.position+1,session.position+2,session.position+3]
      .map(index=>session.items[index]).filter(Boolean).map(next=>lookup(next).word)
    // Example sentences were the cold-start gap: Baidu needs the no-referrer
    // fetch cache path, and the slow/unsupported backup made the old fallback
    // fail. Warm the examples this card can show alongside the next headwords.
    const examples=[...new Set(answers.flatMap(answer=>answer.examples.filter(ex=>ex.en.trim()).slice(0,1).map(example=>example.en)))]
    prefetchPronunciations([...ahead,...examples])
  },[lookup,session.id,session.position,session.items])
  useEffect(()=>{
    if(!pickWord||embeddedSpeech()||navigator.onLine===false)return
    const timer=window.setTimeout(()=>prefetchPronunciations([pickWord]),120)
    return ()=>window.clearTimeout(timer)
  },[pickWord])
  useEffect(()=>{
    if(!picking)return
    let frame=0
    const tick=()=>{
      const start=pickDrag.current
      if(!start)return
      const before=start.cursor
      advancePick(start,performance.now())
      if(start.cursor!==before)setPicker(current=>current?{...current,cursor:start.cursor}:current)
      frame=window.requestAnimationFrame(tick)
    }
    frame=window.requestAnimationFrame(tick)
    return ()=>window.cancelAnimationFrame(frame)
  },[picking,remaining.length])
  useEffect(()=>{
    if(!knownPeek?.fresh)return
    const finish=()=>onKnownDealt?.()
    const hand=card.current
    const target=document.querySelector<HTMLElement>('.known-peek')
    if(!hand||!target||!target.animate||window.matchMedia('(prefers-reduced-motion: reduce)').matches){finish();return}
    const from=hand.getBoundingClientRect(),to=target.getBoundingClientRect()
    if(from.width<1||from.height<1||to.width<1||to.height<1){finish();return}
    // FLIP the compact saved-answer card out of the middle of the big card.
    // It keeps its final proportions (never a squeezed full answer card) and
    // settles in the corner while the detailed card dissolves behind it.
    const tx=from.left+from.width/2-(to.left+to.width/2)
    const ty=from.top+from.height*.54-(to.top+to.height/2)
    let done=false
    target.style.visibility='visible'
    const flight=target.animate([
      {transform:`translate(${tx}px, ${ty}px) scale(.42) rotate(-7deg)`,opacity:0,offset:0},
      {transform:`translate(${tx*.8}px, ${ty*.76}px) scale(.86) rotate(-2.5deg)`,opacity:1,offset:.24},
      {transform:`translate(${tx*.36}px, ${ty*.38-18}px) scale(1.045) rotate(1.5deg)`,opacity:1,offset:.66},
      {transform:'translate(0px, 0px) scale(1) rotate(0deg)',opacity:1,offset:1},
    ],{duration:520,easing:'cubic-bezier(.2,.75,.22,1)',fill:'forwards'})
    const dissolve=hand.animate([
      {opacity:1,transform:'translate3d(0px, 0px, 0px) scale(1)',offset:0},
      {opacity:.7,transform:'translate3d(0px, 3px, 0px) scale(.975)',offset:.38},
      {opacity:0,transform:'translate3d(0px, -10px, 0px) scale(.93)',offset:1},
    ],{duration:330,delay:130,easing:'cubic-bezier(.3,0,.35,1)',fill:'forwards'})
    const end=()=>{
      if(done)return
      done=true
      try { flight.cancel(); dissolve.cancel() } catch { /* already settled */ }
      target.style.removeProperty('visibility')
      finish()
    }
    flight.onfinish=flight.oncancel=end
    return ()=>{
      flight.onfinish=flight.oncancel=null
      if(!done){
        done=true
        flight.cancel(); dissolve.cancel()
        target.style.removeProperty('visibility')
      }
    }
  },[knownPeek?.id,knownPeek?.fresh])
  function swipe(left:boolean, reversed=false) {
    if(picking)return
    applyShift(0)
    if(miss)advance()
    else choose(ratingForDirection(left,turned,reversed))
  }
  const {drag,suppress,cancel:cancelDrag,handlers}=useCardSwipe({
    tableCard:card,
    blocked:()=>committing.current||picking||!!knownPeek?.fresh,
    sensitivity:device.sensitivity,
    move:dx=>applyShift(resistedDrag(dx,108)),
    finish:(left,touch)=>left===null?applyShift(0):swipe(left,touch&&reverse),
  })
  usePad(pad,swipe,applyShift,()=>!!drag.current||picking||!!knownPeek?.fresh)
  const edgeHint=(left:boolean)=>miss?{label:isLast?'完成本轮':'下一张'}:{
    label:swipeLabel(left,turned,reverse),tone:ratingForDirection(left,turned,reverse),
  }
  function cancelPick(){
    pickDrag.current=null
    setPicker(null)
  }
  function startPick(event:PointerEvent<HTMLButtonElement>){
    if(!pickAvailable||committing.current||pickDrag.current||!event.isPrimary||event.button!==0)return
    event.preventDefault()
    const trackWidth=pickTrack.current?.clientWidth||320
    const knobWidth=event.currentTarget.offsetWidth||70
    const maxKnob=Math.max(36,(trackWidth-knobWidth)/2-10)
    pickDrag.current={pointer:event.pointerId,startX:event.clientX,startY:event.clientY,dx:0,dy:0,cursor:0,maxKnob,updated:performance.now()}
    setPicker({dx:0,dy:0,cursor:0,maxKnob})
    try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* pointer capture is optional */ }
  }
  function movePick(event:PointerEvent<HTMLButtonElement>){
    const start=pickDrag.current
    if(!start||event.pointerId!==start.pointer)return
    const dx=event.clientX-start.startX
    const dy=event.clientY-start.startY
    start.dx=dx; start.dy=dy
    advancePick(start,performance.now())
    setPicker({dx,dy,cursor:start.cursor,maxKnob:start.maxKnob})
  }
  function endPick(event:PointerEvent<HTMLButtonElement>){
    const start=pickDrag.current
    if(!start||event.pointerId!==start.pointer)return
    pickDrag.current=null
    const dx=event.clientX-start.startX
    const dy=event.clientY-start.startY
    start.dx=dx; start.dy=dy
    advancePick(start,performance.now())
    const relative=pickerTarget(remaining.length,start.cursor)
    setPicker(null)
    // Upward movement only arms the choice. Lifting the finger commits it.
    if(dy<=-PICK_UP_THRESHOLD&&relative>0) pick(session.position,session.position+relative)
  }
  function keyPick(event:React.KeyboardEvent<HTMLButtonElement>){
    if(!pickAvailable || pickDrag.current)return
    const key=event.key
    if(!['ArrowLeft','ArrowRight','Enter',' ','Escape'].includes(key))return
    event.preventDefault()
    if(key==='Escape'){cancelPick();return}
    if(key==='Enter'||key===' '){
      if(!picker)return
      cancelPick()
      if(pickIndex>0)pick(session.position,session.position+pickIndex)
      return
    }
    const cursor=Math.min(remaining.length-1,Math.max(0,pickIndex+(key==='ArrowRight'?1:-1)))
    setPicker({dx:0,dy:0,cursor,maxKnob:1})
  }
  const slide = dragSide ?? ''
  const missedDirection = (dragHint==='left') !== (!!drag.current?.touch&&reverse)
  const hint = miss?'下一张':swipeLabel(dragHint==='left',turned,!!drag.current?.touch&&reverse)
  const interval=(id:Rating)=>durationLabel(nextReview(previous,id,now.getTime()).minutes)
  const extraQueued = session.undo?.insertedAt
  const answerClick = () => { if(!miss)flip() }
  const fanSpread=Math.max(50,Math.min(82,(typeof window==='undefined'?390:window.innerWidth)*.18))
  const fullscreenSupported=typeof document!=='undefined'&&(document as FullscreenDocument).fullscreenEnabled!==false&&
    Boolean((document.documentElement as FullscreenRoot).requestFullscreen||(document.documentElement as FullscreenRoot).webkitRequestFullscreen)
  const tools=<>
    <GlassButton material="tinted" type="button" disabled={picking || !pickAvailable} onClick={shuffle} title="打乱当前及剩余卡片，保留评分">
      <Shuffle size={18}/><span>{session.shuffled?'再打乱':'乱序背'}</span>
    </GlassButton>
    <CardThemeButton place="review" theme={theme} change={setTheme} disabled={picking||knownPeek?.fresh}/>
    {openBook&&<GlassButton material="tinted" disabled={picking||knownPeek?.fresh} onClick={openBook} aria-label="切换书本" title="切换书本"><BookOpen size={18}/><span>切换书本</span></GlassButton>}
    <GlassButton material="tinted" type="button" disabled={!fullscreenSupported||picking} aria-label={fullscreen?'退出全屏':'进入全屏'} aria-pressed={fullscreen}
      title={!fullscreenSupported?'当前浏览器不支持网页全屏':fullscreen?'退出全屏':'全屏'} onClick={()=>void toggleFullscreen()}>
      {fullscreen?<Minimize2 size={18}/>:<Maximize2 size={18}/>}<span>{fullscreen?'退出全屏':'全屏'}</span>
    </GlassButton>
  </>
  return <div className={'table-view hand-'+hand+(knownPeek&&!picking?' has-peek':'')+(picking?' is-picking':'')}
    {...handlers}
    data-card-theme={theme} data-size={device.cardSize} data-font={device.cardFont} data-controls={device.controls} data-reach={device.reach} data-grading={device.grading}
    onTouchStartCapture={event=>{if(event.touches.length>1){cancelDrag();cancelPick()}}}>
    {glass.lake}
    <div className="table-top">
      <div className="table-exit"><GlassLink material="tinted" href="#/" aria-label="退出学习" title="保留进度并回到主页"><ArrowLeft size={17}/>退出</GlassLink>
        <div>
          <h1 title={session.title} aria-label={session.title}>{titleBreak<0 ? session.title :
            <>{session.title.slice(0,titleBreak)}<span>{session.title.slice(titleBreak)}</span></>}</h1>
          <span>{session.shuffled && '乱序 · '}{prompt?'例句提示':'只看单词'} · {header}</span>
        </div>
      </div>
      <div className="deck-progress">
        <div role="progressbar" aria-label="本轮进度" aria-valuemin={0} aria-valuemax={session.items.length} aria-valuenow={session.position+(miss?1:0)}>
          <i style={{width:progress*100+'%'}}/></div>
        <span>{session.position+1} / {session.items.length}</span>
        <HandToggle hand={hand} onChange={setHand}/>
        <button type="button" className="hand-toggle phone-adjust" aria-label="手机与单手操作" title="手机与单手操作"
          disabled={picking||knownPeek?.fresh} onClick={()=>setCustomize(true)}><SlidersHorizontal size={16}/></button>
      </div>
      <div className="table-options">{tools}</div>
      <DeckMenu disabled={picking||knownPeek?.fresh} palette={palette} title={session.title} dialogOpen={customize||themeOpen}
        subtitle={<>{session.shuffled && '乱序 · '}{prompt?'例句提示':'只看单词'} · {header}</>}
        piles={options.map(({id,name})=>name+' '+totals[id]).join(' · ')}
        hint={miss?'左右滑动卡片，继续下一张。':`左滑${swipeLabel(true,turned,reverse)}，右滑${swipeLabel(false,turned,reverse)}。`}
        actions={[
          {label:session.shuffled?'再打乱':'乱序背',icon:Shuffle,run:shuffle,disabled:!pickAvailable,title:'打乱当前及剩余卡片，保留评分'},
          {label:'卡片主题',icon:Palette,run:()=>setThemeOpen(true)},
          ...(openBook?[{label:'切换书本',icon:BookOpen,run:openBook}]:[]),
          {label:fullscreen?'退出全屏':'进入全屏',icon:fullscreen?Minimize2:Maximize2,run:()=>void toggleFullscreen(),
            disabled:!fullscreenSupported,title:fullscreenSupported?undefined:'当前浏览器不支持网页全屏'},
          {label:'手机与单手操作',icon:SlidersHorizontal,run:()=>setCustomize(true)},
        ]}/>
    </div>
    <div className="felt">
      <div className={'deck-tray'+(!picking&&(knownPeek||undoWord)?' with-undo':'')}>
        {events.length===0 && !picking && <div className="first-swipe">
          <span>← {swipeLabel(true,turned,reverse)}</span>
          <b>左右滑动评分</b>
          <span>{swipeLabel(false,turned,reverse)} →</span>
        </div>}
        <div className="piles" aria-label="本轮分堆">
          {options.map(({id,name,icon:Icon})=><span key={id} className={'pile pile-'+id}><i><Icon size={12} strokeWidth={2.5}/></i>{name}<b key={totals[id]}>{totals[id]}</b></span>)}
        </div>
        {knownPeek&&!picking&&<KnownPeek peek={knownPeek} onUndo={goBack}/>}
        {undoWord&&!picking&&<button type="button" className="known-peek undo-card" onClick={goBack}
          aria-label={'撤销上一张 '+undoWord} title="撤销上一张">
          <small lang="en">{undoWord}</small><strong><RotateCcw size={13}/>撤销评分</strong>
        </button>}
      </div>
      <div className="stack">
        {!picking&&<><div className="sleeve saffron" aria-hidden="true"/><div className="sleeve pine" aria-hidden="true"/>
          {!knownPeek?.fresh&&<SwipeEdges rightward={edgeHint(false)} leftward={edgeHint(true)}/>}
        </>}
        {picking?<div className="picker-fan" aria-hidden="true">
          {pickerWindow(remaining.length,picker.cursor).map(({index,rel})=>{
            const preview=remaining[index]
            const distance=Math.abs(rel)
            const style={
              transform:`translate(${(rel*fanSpread).toFixed(2)}px, ${(distance*distance*2.15).toFixed(2)}px) rotate(${(rel*4.8).toFixed(2)}deg) scale(${Math.max(.68,1-distance*.075).toFixed(3)})`,
              zIndex:Math.round(100-distance*12),
              opacity:Math.max(.28,1-Math.max(0,distance-2.6)*.28),
            }
            return <div className="picker-slot" key={index} data-index={index} style={style}>
              <PickerPreview theme={theme} lookup={lookup} item={preview} includeSupplements={session.includeSupplements}
                place={session.position+index+1} relearn={roundReviews.get(targetKey(preview.target))?.rating==='again'}/>
            </div>
          })}
        </div>:<div className={'hand '+slide} ref={card}
          onClick={event=>{
            if(isSwipeControl(event.target))return
            if(!suppress.current)answerClick()
            suppress.current=false
          }}>
          <div className={'turner'+(turned?' turned':'')}>
            {glass.lens}
            <div className={'flashcard question'+(relearning?' relearning':'')} inert={turned}>
              <div className="stamp-row"><span>{relearning&&<span className="relearn-mark">再看</span>}№ {place}</span><i>✦</i></div>
              <div className="paper-center" data-long={word.length>22}>
                <CardArt theme={theme}/>
                <Word key={theme+device.cardFont} className="face-word" text={word} min={21}/>
                {multiple&&<span className="sense-count">共 {answers.length} 个义项</span>}
                {prompt&&<div className="prompt-line"><p lang="en"><ExampleText text={prompt.en}/></p><Listen text={prompt.en} label="朗读例句" notify={setAudioNotice}/></div>}
              </div>
              <button className="flip-mark" onClick={flip}><FlipHorizontal2 size={16}/>点按翻面</button>
            </div>
            <div className={'flashcard solution'+(relearning?' relearning':'')} inert={!turned}>
              {turned&&<>
                <div className="stamp-row"><span>{relearning&&<span className="relearn-mark">再看</span>}{miss?'需重学':'核对答案'}</span>
                  <StarButton bookId={item.target.bookId} entry={entries.find(e=>e.mark?.star) ?? entries[0]} disabled={knownPeek?.fresh}/><LookupButton word={word} disabled={knownPeek?.fresh}/><button className="icon-button" disabled={knownPeek?.fresh} aria-label="校对词条" title="校对词条" onClick={()=>edit(item.target.bookId,entries[0])}><Pencil size={17}/></button>
                </div>
                <div ref={answerArea} className={'answer-center'+(more?' has-content-below':'')} role="region" aria-label="释义与例句">
                  <div className="word-speech"><Word key={theme+device.cardFont} className="face-word" text={word}/><Listen text={word} label="朗读词头" notify={setAudioNotice} preload/></div>
                  {answers.map((a,index)=><div key={a.id} className={'card-answer'+(multiple?' multiple':'')}>
                    {multiple&&<div className="card-sense-head"><b className="card-sense-number">{index+1}</b>{a.origin==='supplement'&&<span className="card-sense-origin">补充</span>}</div>}
                    {a.ipa&&<span className="ipa">/{a.ipa}/</span>}
                    <strong>{a.pos&&<em>{a.pos} </em>}{a.zh||a.en||'释义待补充'}</strong>
                    {showMnemonic && phonics && a.soundHint && <p className="ink-note sound-hint">近音 · {a.soundHint}<small>仅供联想</small></p>}
                    {a.examples.filter(ex=>ex.en.trim()).slice(0,1).map(ex=><div className="ex-lines" key={ex.en}><div><p lang="en"><ExampleText text={ex.en}/></p>
                      <Listen text={ex.en} label="朗读例句" notify={setAudioNotice}/></div>{ex.zh&&<p>{ex.zh}</p>}</div>)}
                    {showMnemonic && a.mnemonic && <p className="ink-note">助记 · {a.mnemonic}</p>}
                  </div>)}
                </div>
                <div className="card-foot">
                  {more&&<button className="more-answer" title="向下阅读更多释义" aria-label="向下阅读更多释义" onClick={scrollAnswer}><ChevronDown size={17}/></button>}
                  {showMnemonic&&answers.some(a=>a.soundHint)&&<button aria-expanded={phonics} onClick={()=>setPhonics(!phonics)}>{phonics?'收起谐音':'查看谐音'}</button>}
                  {!miss&&<button onClick={flip}><FlipHorizontal2 size={14}/>回到正面</button>}
                </div>
              </>}
            </div>
          </div>
          {dragHint && <div className="ink-stamp" data-missed={!miss&&missedDirection}>{hint}</div>}
        </div>
        }
        {!turned&&!picking&&<Listen text={word} label="朗读词头" className="thumb-listen" notify={setAudioNotice} preload/>}
        {audioNotice&&<div className="audio-notice" role="status">{audioNotice}</div>}
      </div>
      <div className={'commands'+(picking?' is-picking':'')} inert={picking}>
        {miss?<div className="miss-note">
          <div role="status"><strong>已放入需重学</strong>
            <span>{extraQueued!=null?'本轮再练一次 · ':''}{previous&&whenLabel(previous.dueAt,now)} 复习</span></div>
          <GlassButton material="tinted" onClick={goBack}><RotateCcw size={16}/>重选</GlassButton>
          <GlassButton material="tinted" onClick={advance} className="move-on">{isLast?'完成本轮':'下一张'}<ChevronRight size={19}/></GlassButton>
        </div>:<div className="rating-controls">
          {options.map(({id,key,icon:Icon})=>{
            const name=id==='again'?(turned?'记错了':'不记得'):id==='known'?'确定记得':turned?'核对后正确':'翻面核对'
            return <GlassButton material="tinted" className={'rate-button '+id} key={name} aria-label={name} disabled={knownPeek?.fresh} onClick={()=>choose(id)}>
              <span className="rate-icon"><Icon size={20}/></span>
              <span className="rate-copy"><b>{name}</b><small>{id==='hard'&&!turned?'暂不评分':interval(id)+'后复习'}</small></span>
              <kbd>{key}</kbd>
            </GlassButton>
          })}
        </div>}
        <div className="deck-guide">
          <span className="desk-tip">{miss?'空格继续':'空格翻面 · 方向键评分'}</span>
          <span className="touch-tip">{miss ? <>← 左右滑动卡片<i className="edge-guide">或空白处</i>继续 →</> : <>
            <span>← {swipeLabel(true,turned,reverse)}</span><b>滑动卡片<i className="edge-guide">或空白处</i></b><span>{swipeLabel(false,turned,reverse)} →</span>
          </>}</span>
          <PadButton pad={pad}/>
        </div>
      </div>
    </div>
    <div id="deck-picker" className={'card-picker'+(picking?' is-picking':'')+(pickArmed?' is-ready':'')+(pickAvailable?'':' is-disabled')}>
      <div className="pick-caption" id={'pick-caption-'+session.id} aria-live="polite">
        {picker?<>
          <span className="pick-choice">正在选牌 · <b>{pickWord}</b></span>
          <span className="pick-count">{pickIndex+1} / {remaining.length}</span>
          <span className="pick-hint">{!pickDrag.current?'方向键选牌 · 回车确认 · Esc 取消':pickArmed?'松开手确认使用':pickAtStart?'已到第一张 · 向右拖前进':pickAtEnd?'已到最后一张 · 向左拖返回':'继续上滑确认 · 松手返回原卡'}</span>
        </>:<span>{remaining.length<2?'本轮已到最后一张':miss?'先确认当前这张':<>左右拖动滑钮选牌 <i>·</i> 上滑松手确认</>}</span>}
      </div>
      <div className="pick-track" ref={pickTrack}>
        <span className="pick-rail" aria-hidden="true"/><span className="pick-mid" aria-hidden="true"/>
        <button type="button" className="pick-knob" disabled={!pickAvailable}
          data-glass-host={palette?'picker':undefined}
          aria-label="左右拖动选牌，上滑松手确认。键盘用左右方向键选牌，回车确认，Esc 取消。"
          onKeyDown={keyPick} onBlur={()=>{if(!pickDrag.current)cancelPick()}}
          aria-describedby={'pick-caption-'+session.id}
          style={{'--pick-x':pickX+'px','--pick-y':pickY+'px'} as CSSProperties}
          onPointerDown={startPick} onPointerMove={movePick} onPointerUp={endPick} onPointerCancel={cancelPick}
          onLostPointerCapture={event=>{if(pickDrag.current?.pointer===event.pointerId)cancelPick()}}>
          {palette&&<Suspense fallback={null}>
            <PickerGlass key={palette} track={pickTrack} x={pickX} y={pickY} picking={picking} armed={pickArmed}/>
          </Suspense>}
          <span className="pick-grip" aria-hidden="true"><i/><i/><i/></span>
        </button>
      </div>
    </div>
    {themeOpen && createPortal(<ThemeDialog initial={theme} apply={setTheme} close={()=>setThemeOpen(false)}/>,document.body)}
    {customize && <PhoneOptions initial={{...device,hand}} close={()=>setCustomize(false)} apply={next=>{
      setHand(next.hand);setDevice(next)
    }}/>}
  </div>
}
