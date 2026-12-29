import { useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { showPlanArt } from './liquid.ts'

const root=document.documentElement
const solid=matchMedia('(prefers-reduced-transparency: reduce), (forced-colors: active)')
const enabled=()=>root.dataset.surface==='glass'&&!solid.matches
function subscribe(update:()=>void) {
  const observer=new MutationObserver(update)
  observer.observe(root,{attributes:true,attributeFilter:['data-surface']})
  solid.addEventListener('change',update)
  return ()=>{observer.disconnect();solid.removeEventListener('change',update)}
}

export function PlanPanel({children,progress}:{children:ReactNode;progress?:number}) {
  const glass=useSyncExternalStore(subscribe,enabled)
  const sky=useRef<HTMLCanvasElement>(null)
  const ring=useRef<HTMLCanvasElement>(null)
  const welcome=progress===undefined
  useLayoutEffect(()=>{
    if(glass&&sky.current&&window.ResizeObserver)return showPlanArt(sky.current,ring.current)
  },[glass,welcome])
  return <section className={welcome?'welcome-banner':'day-plan'}>
    {glass&&<canvas ref={sky} className="lake-art" aria-hidden="true"/>}
    {children}
    {!welcome&&<div className={'today-ring'+(progress===100?' complete':'')}>
      {glass&&<canvas ref={ring} className="liquid-lens" aria-hidden="true"/>}
      <svg viewBox="0 0 152 152" aria-hidden="true"><circle cx="76" cy="76" r="66"/>
        <circle cx="76" cy="76" r="66" pathLength="100" strokeDasharray={progress+' 100'} transform="rotate(-90 76 76)"/>
      </svg>
      <b>{progress}<small>%</small></b><span>今日进度</span>
    </div>}
  </section>
}
