import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { showWallpaper, type Scene, type Material } from './liquid.ts'
import { bevelMap } from './optics.ts'

const root=document.documentElement
const enabled=()=>root.dataset.surface==='glass'
function subscribe(update:()=>void) {
  const observer=new MutationObserver(update)
  observer.observe(root,{attributes:true,attributeFilter:['data-surface']})
  return ()=>observer.disconnect()
}

const shapes = [
  ['pill',160,52,26,11,15],
  ['bubble',80,80,40,13,19],
  ['bar',360,68,34,12,18],
  ['pane',340,168,26,9,11],
] as const

function maps() {
  if(!CSS.supports('backdrop-filter','url(#lens)'))return []
  try {
    const canvas=document.createElement('canvas')
    const context=canvas.getContext('2d')
    if(!context)return []
    return shapes.map(([id,w,h,r,d,scale])=>{
      canvas.width=w
      canvas.height=h
      const bitmap=context.createImageData(w,h)
      bitmap.data.set(bevelMap(w,h,r,d))
      context.putImageData(bitmap,0,0)
      return {id,src:canvas.toDataURL(),scale}
    })
  } catch { return [] } // A browser can disable canvas readback.
}

function Optics() {
  const [filters]=useState(maps)
  useEffect(()=>{
    if(filters.length)root.dataset.refraction='on'
    return ()=>{delete root.dataset.refraction}
  },[filters])

  useEffect(()=>{
    const motion=matchMedia('(prefers-reduced-motion: reduce)')
    const controls='.button,.guide-help,.segmented button,.rate-button,.pick-knob,.table-options button,.book-tile,.volume-option,.practice-links a,.theme-options button'
    let hot:HTMLElement|null=null
    let frame=0,x=0,y=0
    function clear() {
      cancelAnimationFrame(frame)
      frame=0
      hot?.style.removeProperty('--lens-x')
      hot?.style.removeProperty('--lens-y')
      hot=null
    }
    function shine(){
      frame=0
      if(!hot)return
      const rect=hot.getBoundingClientRect()
      if(!rect.width||!rect.height)return
      hot.style.setProperty('--lens-x', Math.round((x-rect.left)/rect.width*100)+'%')
      hot.style.setProperty('--lens-y', Math.round((y-rect.top)/rect.height*100)+'%')
    }
    function follow(event:PointerEvent) {
      if(motion.matches || !(event.target instanceof Element))return
      const control=event.target.closest<HTMLElement>(controls)
      if(control!==hot){clear();hot=control}
      if(!control)return
      x=event.clientX
      y=event.clientY
      if(!frame)frame=requestAnimationFrame(shine)
    }
    const end=(event:PointerEvent)=>{if(event.pointerType!=='mouse')clear()}
    document.addEventListener('pointerdown',follow,{passive:true})
    document.addEventListener('pointermove',follow,{passive:true})
    document.addEventListener('pointerup',end)
    document.addEventListener('pointercancel',clear)
    document.addEventListener('pointerleave',clear)
    return ()=>{
      clear()
      document.removeEventListener('pointerdown',follow)
      document.removeEventListener('pointermove',follow)
      document.removeEventListener('pointerup',end)
      document.removeEventListener('pointercancel',clear)
      document.removeEventListener('pointerleave',clear)
    }
  },[])
  return <svg className="glass-filters" width="0" height="0" aria-hidden="true" focusable="false">
    <defs>{filters.map(({id,src,scale})=>
      <filter id={'lens-'+id} key={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feImage href={src} x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="bevel"/>
        <feDisplacementMap in="SourceGraphic" in2="bevel" scale={scale} xChannelSelector="R" yChannelSelector="G"/>
      </filter>
    )}</defs>
  </svg>
}

const SceneContext=createContext<Scene|null>(null)

export function LiquidLens({material='sheet'}:{material?:Material}) {
  const scene=useContext(SceneContext)
  const ref=useRef<HTMLCanvasElement>(null)
  useLayoutEffect(()=>{
    if(scene&&ref.current)return scene.mount(ref.current,material)
  },[scene,material])
  return scene?<canvas className="liquid-lens" aria-hidden="true" ref={ref}/>:null
}

const solid=matchMedia('(prefers-reduced-transparency: reduce), (forced-colors: active)')
function listenSolid(update:()=>void) {
  solid.addEventListener('change',update)
  return ()=>solid.removeEventListener('change',update)
}

export function GlassEffects({children,table,className}:{children:ReactNode;table:boolean;className:string}) {
  const glass=useSyncExternalStore(subscribe,enabled)
  const reduce=useSyncExternalStore(listenSolid,()=>solid.matches)
  const active=glass&&!reduce&&!table
  const ref=useRef<HTMLCanvasElement>(null)
  const [scene,setScene]=useState<Scene|null>(null)
  useLayoutEffect(()=>{
    if(!ref.current||!active||!window.ResizeObserver)return
    const dispose=showWallpaper(ref.current,setScene)
    return ()=>{dispose();setScene(null)}
  },[active])
  return <SceneContext value={active?scene:null}><div className={className}>
    {active&&<canvas className="glass-sky" aria-hidden="true" ref={ref}/>}
    {glass&&!reduce&&<Optics/>}
    {children}
  </div></SceneContext>
}
