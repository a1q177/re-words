import { useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { showGlassArt } from './liquid.ts'
import type { CardTheme } from './cardThemes.ts'

const root=document.documentElement
const solid=matchMedia('(prefers-reduced-transparency: reduce), (forced-colors: active)')
const enabled=()=>root.dataset.surface==='glass'&&!solid.matches
function subscribe(update:()=>void) {
  const observer=new MutationObserver(update)
  observer.observe(root,{attributes:true,attributeFilter:['data-surface']})
  solid.addEventListener('change',update)
  return ()=>{observer.disconnect();solid.removeEventListener('change',update)}
}

// The light behind the glass is shared by the whole window. Only the small
// surfaces under the pointer change when it moves.
export function GlassLight() {
  const glass=useSyncExternalStore(subscribe,enabled)
  useLayoutEffect(()=>{
    if (!glass) return
    const motion=matchMedia('(prefers-reduced-motion: reduce)')
    let frame=0
    const follow=(e:PointerEvent)=>{
      if(!e.isPrimary || motion.matches || !(e.target instanceof Element))return
      const control=e.target.closest<HTMLElement>('.button,.book-tile,.volume-option,.practice-links a,.rate-button,.guide-help,.home-search,.day-plan,.welcome-banner')
      if(!control)return
      cancelAnimationFrame(frame)
      frame=requestAnimationFrame(()=>{
        const box=control.getBoundingClientRect()
        if(!box.width||!box.height)return
        control.style.setProperty('--light-x',Math.round(100*(e.clientX-box.left)/box.width)+'%')
        control.style.setProperty('--light-y',Math.round(100*(e.clientY-box.top)/box.height)+'%')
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
  return <div className="glass-light" aria-hidden="true"/>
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

export function PlanPanel({children,progress}:{children:ReactNode;progress?:number}) {
  const glass=useSyncExternalStore(subscribe,enabled)
  const sky=useRef<HTMLCanvasElement>(null)
  const lens=useRef<HTMLCanvasElement>(null)
  const welcome=progress===undefined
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
    </div> : <div className={'today-ring'+(progress===100?' complete':'')}>
      {surface}
      <svg viewBox="0 0 152 152" aria-hidden="true"><circle cx="76" cy="76" r="66"/>
        <circle cx="76" cy="76" r="66" pathLength="100" strokeDasharray={progress+' 100'} transform="rotate(-90 76 76)"/>
      </svg>
      <b>{progress}<small>%</small></b><span>今日进度</span>
    </div>}
  </section>
}
