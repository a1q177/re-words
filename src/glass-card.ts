// Adapted from GlassCard's frosted surface and GlassLayer (MIT,
// https://github.com/bilalgursen/liquid-glass). The deck already owns a
// canvas of the lake. Sampling it directly avoids capturing text, the back
// of the turning card, or the outgoing word as part of the next card.
import { DESIGN_HEIGHT, type GlassLens } from './vendor/liquid-glass/engine.ts'
import { createAdapting, readLevels } from './vendor/liquid-glass/glass-adapt.ts'
import { FROSTED, faceOf } from './vendor/liquid-glass/glass-surface.tsx'

type CardShape = Pick<GlassLens,'width'|'height'|'radius'|'screenX'|'screenY'> & {
  crop?:readonly [number,number,number,number]
  paint:NonNullable<GlassLens['refraction']>['paint']
}

export function createGlassCard(lake?:HTMLCanvasElement) {
  let previous=''
  let face:ReturnType<typeof faceOf>
  return ({width,height,radius,screenX,screenY,crop,paint}:CardShape,dark:boolean):GlassLens=>{
    // The lake is static. Read the light once per size or palette, keeping
    // the tint steady while the user swipes the word across the table.
    const key=[width,height,dark,lake?.width,lake?.height,document.documentElement.dataset.theme].join('/')
    if(key!==previous){
      previous=key
      face=faceOf('frosted',width,height,dark)
      if(lake&&crop){
        const [x,y,w,h]=crop
        const levels=readLevels(lake,{x,y,w,h},w/width,dark?'#142840':'#fff')
        if(levels){
          const adapting=createAdapting(false,dark)
          adapting.read(levels)
          adapting.step(0,true)
          adapting.apply(face)
        }
      }
    }
    const unit=height/DESIGN_HEIGHT
    return {
      width,height,radius,screenX,screenY,face,
      left:0,top:0,cx:width/2,cy:height/2,hx:width/2,hy:height/2,bodyX:0,
      unit,bevel:Math.min(DESIGN_HEIGHT*.42,radius*1.2/unit),
      color:[1,1,1],surface:dark?[.07,.14,.21]:[1,1,1],edgeClear:.2,
      strength:0,cursorLight:false,shadow:0,shadowSoftness:20,shadowOffset:11,
      refraction:{
        paint,front:false,refract:44,magnify:0,dispersion:0,blurCenter:.35,blurEdge:2.2,
        frost:0,blur:face.frost??FROSTED.frost,blurMix:1,radial:.065,
      },
    }
  }
}
