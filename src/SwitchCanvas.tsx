// The track, lens and spring model are from Liquid Glass UI's Switch.tsx.
// The existing checkbox owns focus, label activation and form changes.
import { useEffect, useMemo, useRef } from 'react'
import { drawTrack, scaleOptics } from './vendor/liquid-glass/controls/glass/draw.ts'
import { PRESS, pressedLens, saturate, sliderOptics, stepSpring } from './vendor/liquid-glass/controls/glass/physics.ts'
import { useGlassCanvas } from './vendor/liquid-glass/controls/glass/useGlassCanvas.ts'

const TRACK = { w: 137, h: 60 }
const KNOB = { w: 81, h: 51 }
const PAD = (TRACK.h - KNOB.h) / 2
// Keep the transparent canvas inside the narrowest phone dialog.
const MARGIN = { x: 24, top: 50, bottom: 130 }
const unit = 28 / TRACK.h
const travel = TRACK.w - KNOB.w - PAD * 2
const width = (TRACK.w + MARGIN.x * 2) * unit
const height = (TRACK.h + MARGIN.top + MARGIN.bottom) * unit
const lensScale = 1.55
const optics = { ...scaleOptics(sliderOptics, KNOB.h * lensScale / 120), refraction: 26, cornerRadius: 999 }

export function SwitchCanvas({checked,palette}:{checked:boolean;palette:string}) {
  const color = useMemo(()=>{
    const style=getComputedStyle(document.documentElement)
    return (style.getPropertyValue('--solid')||style.getPropertyValue('--accent')).trim()
  },[palette])
  const sim = useRef({
    pos:{x:checked?1:0,v:0}, press:{x:0,v:0}, pressed:false, dragPos:null as number|null,
  })
  const {canvasRef,failed,invalidate}=useGlassCanvas({
    width,height,unit,cursorLight:true,
    step(dt,reduced) {
      const s=sim.current
      const target=s.dragPos??(checked?1:0)
      if(reduced){
        s.pos={x:target,v:0}
        s.press={x:0,v:0}
        return false
      }
      const travelling=s.dragPos===null && Math.abs(s.pos.x-target)>.08
      const a=s.dragPos!==null?stepSpring(s.pos,target,40,1,dt):stepSpring(s.pos,target,15,.7,dt)
      const b=stepSpring(s.press,s.pressed||travelling?1:0,PRESS.omega,PRESS.zeta,dt)
      return a||b
    },
    draw(_bg,_fg,tokens,_theme,paint) {
      const s=sim.current
      paint(drawTrack,{
        x:MARGIN.x*unit, y:(MARGIN.top+TRACK.h/2)*unit,
        length:TRACK.w*unit, height:TRACK.h*unit, fillEnd:(MARGIN.x+TRACK.w)*unit,
        track:tokens.track,accent:color||tokens.accent,fillOpacity:saturate(s.pos.x),
      })
      const lens=pressedLens(s.press.x,KNOB,{w:KNOB.w*lensScale,h:KNOB.h*lensScale},1,optics)
      const host=canvasRef.current?.parentElement
      if(host&&!host.hasAttribute('data-drawn'))host.setAttribute('data-drawn','')
      return {
        ...lens,x:MARGIN.x+PAD+KNOB.w/2+s.pos.x*travel,y:MARGIN.top+TRACK.h/2,
        stretchX:1,stretchY:1,shiftX:0,frostCenter:'#ffffff',frostEdge:'#e9ebef',
      }
    },
  })

  useEffect(()=>{
    const host=canvasRef.current?.parentElement
    const input=host?.querySelector('input')
    if(!host||!input||failed)return
    const s=sim.current
    let drag:{id:number;start:number;on:boolean;trail:{x:number;t:number}[]}|undefined
    let suppress=false
    const down=(e:PointerEvent)=>{
      if(!e.isPrimary||e.button!==0||drag||input.disabled)return
      input.setPointerCapture(e.pointerId)
      suppress=false
      s.pressed=true
      drag={id:e.pointerId,start:e.clientX,on:input.checked,trail:[{x:e.clientX,t:e.timeStamp}]}
      invalidate()
    }
    const move=(e:PointerEvent)=>{
      if(!drag||drag.id!==e.pointerId)return
      drag.trail.push({x:e.clientX,t:e.timeStamp})
      while(drag.trail.length>2&&e.timeStamp-drag.trail[0].t>80)drag.trail.shift()
      const dx=e.clientX-drag.start
      if(s.dragPos===null&&Math.abs(dx)<3)return
      s.dragPos=saturate(Number(drag.on)+dx/(travel*unit))
      invalidate()
    }
    const end=(e:PointerEvent)=>{
      if(!drag||drag.id!==e.pointerId)return
      const [first]=drag.trail
      drag=undefined
      s.pressed=false
      const pos=s.dragPos
      s.dragPos=null
      invalidate()
      if(e.type!=='pointerup'||pos===null)return
      const span=e.timeStamp-first.t
      const speed=span>0&&span<=160?(e.clientX-first.x)/span:0
      const next=Math.abs(speed)>=.11?speed>0:pos>.5
      suppress=true
      if(next!==input.checked)input.click()
    }
    const click=(e:MouseEvent)=>{
      if(!suppress||e.detail===0)return
      suppress=false
      e.preventDefault()
      e.stopPropagation()
    }
    input.addEventListener('pointerdown',down)
    input.addEventListener('pointermove',move)
    input.addEventListener('pointerup',end)
    input.addEventListener('pointercancel',end)
    input.addEventListener('lostpointercapture',end)
    input.addEventListener('click',click,true)
    return ()=>{
      host.removeAttribute('data-drawn')
      input.removeEventListener('pointerdown',down)
      input.removeEventListener('pointermove',move)
      input.removeEventListener('pointerup',end)
      input.removeEventListener('pointercancel',end)
      input.removeEventListener('lostpointercapture',end)
      input.removeEventListener('click',click,true)
      s.pressed=false
      s.dragPos=null
    }
  },[failed,canvasRef,invalidate])
  return <canvas ref={canvasRef} data-theme={palette.startsWith('dark-')?'dark':'light'} aria-hidden="true"
    style={{position:'absolute',left:-MARGIN.x*unit,top:-MARGIN.top*unit,width,height,pointerEvents:'none',visibility:failed?'hidden':undefined}}/>
}
