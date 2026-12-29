import { useEffect, useState, useSyncExternalStore } from 'react'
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

// The wallpaper stays still under the moving interface. The highlights follow
// the contours of the two overlapping ribbons, even on a very tall display.
function Backdrop(){
  return <div className="glass-sky" aria-hidden="true">
    <svg viewBox="0 0 1280 960" preserveAspectRatio="none" focusable="false">
      <defs>
        <linearGradient id="silk" x1="10%" y1="20%" x2="95%" y2="92%">
          <stop stopColor="var(--water)" stopOpacity=".08"/>
          <stop offset=".28" stopColor="var(--water)" stopOpacity=".6"/>
          <stop offset=".54" stopColor="var(--tide)" stopOpacity=".14"/>
          <stop offset=".86" stopColor="var(--iris)" stopOpacity=".62"/>
          <stop offset="1" stopColor="var(--ice)" stopOpacity=".76"/>
        </linearGradient>
        <linearGradient id="shine" x1="0%" y1="0%" x2="80%" y2="100%">
          <stop stopColor="var(--ice)" stopOpacity=".15"/>
          <stop offset=".48" stopColor="var(--ice)" stopOpacity=".04"/>
          <stop offset=".88" stopColor="var(--ice)" stopOpacity=".54"/>
          <stop offset="1" stopColor="var(--ice)" stopOpacity=".06"/>
        </linearGradient>
        <linearGradient id="rim" x2="100%" y2="0%">
          <stop stopColor="var(--ice)" stopOpacity=".14"/>
          <stop offset=".52" stopColor="var(--ice)" stopOpacity=".94"/>
          <stop offset=".74" stopColor="var(--water)" stopOpacity=".37"/>
          <stop offset="1" stopColor="var(--ice)"/>
        </linearGradient>
      </defs>
      <path fill="url(#silk)" d="M-40 203C244 50 395 794 882 648S1078 97 1340-58V640C730 1214 355 394-40 608Z"/>
      <path fill="url(#shine)" stroke="url(#rim)" strokeWidth="2" d="M-80 349C490 472 492 818 873 641S1123 137 1356-29V-80H-80Z"/>
      <path fill="url(#silk)" stroke="url(#rim)" strokeWidth="2" d="M-48 942C145 1162 331 396 803 447S1170 760 1394 605V1066H-48Z"/>
      <path fill="url(#shine)" d="M-42 1092C230 928 311 515 736 461S1189 717 1370 549V1092Z"/>
      <path fill="url(#silk)" stroke="url(#rim)" strokeWidth="2" d="M-66 777C269 430 605 1051 988 781S1170 318 1370 187V1194H-66Z"/>
    </svg>
  </div>
}

export function GlassEffects() {
  const glass=useSyncExternalStore(subscribe,enabled)
  return glass?<><Backdrop/><Optics/></>:null
}
