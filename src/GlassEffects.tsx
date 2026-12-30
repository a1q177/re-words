import { useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { showGlassArt } from './liquid.ts'
import type { CardTheme } from './cardThemes.ts'

const root=document.documentElement
const solid=matchMedia('(prefers-reduced-transparency: reduce), (forced-colors: active)')
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const narrow=matchMedia('(max-width:780px)')
const isGlass=()=>root.dataset.surface==='glass'
const enabled=()=>isGlass()&&!solid.matches
const listeners=new Set<()=>void>()
const notify=()=>listeners.forEach(update=>update())
const appearance=new MutationObserver(notify)
function subscribe(update:()=>void) {
  if(!listeners.size){
    appearance.observe(root,{attributes:true,attributeFilter:['data-surface','data-scheme','data-theme']})
    solid.addEventListener('change',notify)
    reduced.addEventListener('change',notify)
    narrow.addEventListener('change',notify)
  }
  listeners.add(update)
  return ()=>{
    listeners.delete(update)
    if(listeners.size)return
    appearance.disconnect()
    solid.removeEventListener('change',notify)
    reduced.removeEventListener('change',notify)
    narrow.removeEventListener('change',notify)
  }
}

// The DOM painter uses roundRect on both contexts and paths. Older devices
// keep native controls and the CSS highlight, including while a chunk loads.
const canPaint=typeof CanvasRenderingContext2D!=='undefined'&&'roundRect' in CanvasRenderingContext2D.prototype
  &&typeof Path2D!=='undefined'&&'roundRect' in Path2D.prototype
  &&typeof ResizeObserver!=='undefined'&&typeof IntersectionObserver!=='undefined'
const palette=()=>enabled()&&canPaint&&!reduced.matches ? root.dataset.scheme+'-'+root.dataset.theme : ''
const mobilePalette=()=>narrow.matches?palette():''
export function useGlassPalette(mobileOnly=false) {
  return useSyncExternalStore(subscribe,mobileOnly?mobilePalette:palette)
}

export function useGlassSurface() {
  return useSyncExternalStore(subscribe,isGlass)
}

// The light behind the glass is shared by the whole window. Only the small
// surfaces under the pointer change when it moves.
export function GlassLight() {
  const glass=useSyncExternalStore(subscribe,enabled)
  useLayoutEffect(()=>{
    if (!glass) return
    let frame=0,pending:PointerEvent|null=null
    const follow=(e:PointerEvent)=>{
      if(!e.isPrimary || reduced.matches || !(e.target instanceof Element))return
      const control=e.target.closest<HTMLElement>('.button,.book-tile,.volume-option,.practice-links a,.rate-button,.day-plan,.welcome-banner')
      if(!control||control.matches('[data-glass-host][data-glass-ready]'))return
      pending=e
      if(frame)return
      frame=requestAnimationFrame(()=>{
        frame=0
        const event=pending
        pending=null
        if(!event||!(event.target instanceof Element))return
        const current=event.target.closest<HTMLElement>('.button,.book-tile,.volume-option,.practice-links a,.rate-button,.day-plan,.welcome-banner')
        if(!current||current.matches('[data-glass-host][data-glass-ready]'))return
        const box=current.getBoundingClientRect()
        if(!box.width||!box.height)return
        current.style.setProperty('--light-x',Math.round(100*(event.clientX-box.left)/box.width)+'%')
        current.style.setProperty('--light-y',Math.round(100*(event.clientY-box.top)/box.height)+'%')
      })
    }
    document.addEventListener('pointermove',follow,{passive:true})
    document.addEventListener('pointerdown',follow,{passive:true})
    return ()=>{
      cancelAnimationFrame(frame)
      document.removeEventListener('pointermove',follow)
      document.removeEventListener('pointerdown',follow)
    }
  },[glass])
  if(!glass)return null
  // The page colour already supplies the base tint. Capturing this fixed
  // wash as an overlay invalidates every scrolling backdrop on every frame.
  return <div className="glass-light" aria-hidden="true" data-glass-skip=""/>
}

// The library can contain many books. Attach a view only to a visible tile,
// and release its texture when the shelf scrolls out of view.
export function ShelfGlass() {
  const glass=useSyncExternalStore(subscribe,enabled)
  const lens=useRef<HTMLCanvasElement>(null)
  useLayoutEffect(()=>{
    const canvas=lens.current
    if(!glass||!canvas||!window.ResizeObserver||!window.IntersectionObserver)return
    let dispose:(()=>void)|undefined
    const observer=new IntersectionObserver(([entry])=>{
      if(entry.isIntersecting)dispose??=showGlassArt(canvas,{kind:'shelf'})
      else {dispose?.();dispose=undefined}
    })
    observer.observe(canvas.parentElement!)
    return ()=>{observer.disconnect();dispose?.()}
  },[glass])
  return glass?<canvas className="shelf-glass" ref={lens} aria-hidden="true"/>:null
}

// The lake stays on the table. Both sides of a turning card share the lens,
// independent of the text, its scroll position and the controls above it.
export function useCardGlass(theme:CardTheme,picking=false) {
  const glass=useSyncExternalStore(subscribe,enabled)&&theme==='glass'
  const sky=useRef<HTMLCanvasElement>(null)
  const lens=useRef<HTMLCanvasElement>(null)
  useLayoutEffect(()=>{
    if(glass&&!picking&&sky.current&&lens.current&&window.ResizeObserver)
      return showGlassArt(lens.current,{kind:'deck',sky:sky.current})
  },[glass,picking])
  return {
    lake:glass&&<canvas ref={sky} className="deck-lake" aria-hidden="true"/>,
    lens:glass&&<span className="card-glass" aria-hidden="true"><canvas ref={lens}/></span>,
  }
}

export function PlanPanel({children,plan}:{children:ReactNode;plan?:{percent:number;edit:()=>void}}) {
  const glass=useSyncExternalStore(subscribe,enabled)
  const sky=useRef<HTMLCanvasElement>(null)
  const lens=useRef<HTMLCanvasElement>(null)
  const welcome=plan===undefined
  useLayoutEffect(()=>{
    if(glass&&sky.current&&lens.current&&window.ResizeObserver)return showGlassArt(lens.current,{kind:'plan',sky:sky.current})
  },[glass,welcome])
  const surface=glass&&<>
    <canvas ref={lens} className="liquid-lens" aria-hidden="true"/>
    <i className="lens-glint" aria-hidden="true"/>
  </>
  return <section className={welcome?'welcome-banner':'day-plan'}>
    {glass&&<canvas ref={sky} className="lake-art" aria-hidden="true"/>}
    {children}
    {welcome ? <div className="paper-art" aria-hidden="true">
      <i/><i/><div>{surface}<b>Aa</b><span>vocabulary</span><em/><em/></div>
    </div> : <button type="button" className={'today-ring'+(plan.percent===100?' complete':'')}
      aria-label={'今日进度 '+plan.percent+'%，调整每日计划'} aria-haspopup="dialog" onClick={plan.edit}>
      {surface}
      <svg viewBox="0 0 152 152" aria-hidden="true"><circle cx="76" cy="76" r="66"/>
        <circle cx="76" cy="76" r="66" pathLength="100" strokeDasharray={plan.percent+' 100'} transform="rotate(-90 76 76)"/>
      </svg>
      <b>{plan.percent}<small>%</small></b>
      <span className="plan-ring-label">
        <SlidersHorizontal size={14} aria-hidden="true"/>
        <span>今日进度</span><span>调整计划</span>
      </span>
    </button>}
  </section>
}
