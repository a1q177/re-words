import { useLayoutEffect, type RefObject } from 'react'
import { followGlass, GlassLayer, type GlassOptics } from './vendor/liquid-glass/glass-layer.tsx'

const lens:GlassOptics={
  tintColor:'#a5daff',bendMode:'bezel',bendDepth:.69,refraction:1.92,zoom:1.35,
  rimShine:.98,dispersion:.45,rimWidth:1.65,shadow:1.15,shadowOffset:.58,
}
const ready:GlassOptics={...lens,tintColor:'#269588',borderColor:'#c6fff4',borderAlpha:.7}

type Props={
  track:RefObject<HTMLDivElement|null>
  x:number; y:number; picking:boolean; armed:boolean
}

export function PickerGlass({track,x,y,picking,armed}:Props) {
  // The picker owns both axes. Re-sample the rail until the knob has returned
  // to centre, without adding the normal button's second, rubber-band pull.
  useLayoutEffect(()=>{
    if(track.current)followGlass(track.current)
  },[track,x,y,picking])
  return <GlassLayer surface="liquid" backdrop=".table-view" except="dialog,.felt,.table-top,.pick-caption"
    swell={false} flash={.15} tint={armed ? .58 : picking ? .18 : .32} optics={armed?ready:lens}/>
}
