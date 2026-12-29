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

export function SwitchCanvas({checked,palette,pressed,preview}:{
  checked:boolean; palette:string; pressed:boolean; preview:number|null
}) {
  const color = useMemo(()=>{
    const style=getComputedStyle(document.documentElement)
    return (style.getPropertyValue('--solid')||style.getPropertyValue('--accent')).trim()
  },[palette])
  const sim = useRef({
    pos:{x:checked?1:0,v:0}, press:{x:0,v:0},
  })
  const {canvasRef,failed}=useGlassCanvas({
    width,height,unit,cursorLight:true,
    step(dt,reduced) {
      const s=sim.current
      const target=preview??(checked?1:0)
      if(reduced){
        s.pos={x:target,v:0}
        s.press={x:0,v:0}
        return false
      }
      const travelling=preview===null && Math.abs(s.pos.x-target)>.08
      const a=preview!==null?stepSpring(s.pos,target,40,1,dt):stepSpring(s.pos,target,15,.7,dt)
      const b=stepSpring(s.press,pressed||travelling?1:0,PRESS.omega,PRESS.zeta,dt)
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
    return ()=>{host?.removeAttribute('data-drawn')}
  },[failed,canvasRef])
  return <canvas ref={canvasRef} data-theme={palette.startsWith('dark-')?'dark':'light'} aria-hidden="true"
    style={{position:'absolute',left:-MARGIN.x*unit,top:-MARGIN.top*unit,width,height,pointerEvents:'none',visibility:failed?'hidden':undefined}}/>
}
