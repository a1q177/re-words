import { lensCrop } from './optics.ts'
import type { GlassEngine, GlassView } from './vendor/liquid-glass/engine.ts'
import { drawWallpaper } from './wallpaper.ts'

// The progress lens and its landscape scroll as one picture. Render just this
// small circle once for each layout or palette, then keep its pixels at rest.
function attachLens(engine:GlassEngine,sky:HTMLCanvasElement,canvas:HTMLCanvasElement) {
  const ctx=canvas.getContext('2d')
  if(!ctx)return
  const host=canvas.parentElement!
  const clear=()=>{delete host.dataset.glassReady}
  const view:GlassView={
    canvas,ctx,dirty:true,visible:true,parts:['bend','lit'],
    step:()=>false,
    lens(){
      const box=host.getBoundingClientRect()
      const backdrop=sky.getBoundingClientRect()
      if(!box.width||!box.height||!backdrop.width||!backdrop.height)return null
      const {width,height}=box
      const radius=Math.min(width,height)/2
      const dark=document.documentElement.dataset.scheme==='dark'
      const depth=radius*.31
      return {
        left:-host.clientLeft,top:-host.clientTop,width,height,
        unit:Math.min(1,radius/60),cx:width/2,cy:height/2,hx:width/2,hy:height/2,
        radius,bodyX:0,bevel:32,screenX:box.left+radius,screenY:box.top+radius,
        color:dark?[.06,.13,.22]:[1,1,1],surface:dark?[.07,.14,.21]:[1,1,1],
        edgeClear:.22,strength:1,cursorLight:false,pointerLight:false,
        shadow:0,shadowSoftness:20,shadowOffset:11,
        tune:{rim:1.12,inner:.36,frostEdge:.3,mirror:0},
        border:[1,1,1],borderWidth:1,borderAlpha:dark ? .28 : .6,
        refraction:{
          paint(back){
            back.drawImage(sky,...lensCrop(sky,backdrop,box),0,0,width,height)
          },
          bezel:{depth,bend:depth*1.85,split:.16,shine:.72,zoom:1.12},
          refract:44,magnify:0,dispersion:.16,blurCenter:.35,blurEdge:2,
          frost:dark ? .55 : .68,blur:2.5,
        },
      }
    },
    drawn(){
      host.dataset.glassReady=''
      view.visible=false
    },
    lost:clear,
  }
  engine.add(view)
  return {
    refresh(){view.visible=true;view.dirty=true;engine.wake()},
    dispose(){engine.remove(view);clear()},
  }
}

// Skip WebGL compilation and texture transfers on touch-first or small screens.
const detailed='(min-width:781px) and (hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)'
export function showPlanArt(sky:HTMLCanvasElement,ring:HTMLCanvasElement|null) {
  const query=matchMedia(detailed)
  const root=document.documentElement
  let lens:ReturnType<typeof attachLens>,stopped=false,loading=false
  let frame=0,last=''
  function update(){
    frame=0
    if(stopped||root.dataset.surface!=='glass')return
    const key=[sky.clientWidth,sky.clientHeight,devicePixelRatio,root.dataset.scheme,root.dataset.theme].join('/')
    if(key!==last){
      if(!drawWallpaper(sky))return
      last=key
    }
    if(!ring||!query.matches){
      lens?.dispose()
      lens=undefined
      return
    }
    if(lens){lens.refresh();return}
    if(loading)return
    loading=true
    void import('./vendor/liquid-glass/engine.ts').then(({getGlassEngine})=>{
      if(stopped||!query.matches)return
      const engine=getGlassEngine()
      if(engine)lens=attachLens(engine,sky,ring)
    }).catch(()=>{ /* The translucent CSS ring is already visible. */ })
      .finally(()=>{loading=false})
  }
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(update)}
  const observer=new ResizeObserver(schedule)
  observer.observe(sky)
  if(ring)observer.observe(ring.parentElement!)
  const colors=new MutationObserver(schedule)
  colors.observe(root,{attributes:true,attributeFilter:['data-scheme','data-theme']})
  query.addEventListener('change',schedule)
  return ()=>{
    stopped=true
    cancelAnimationFrame(frame)
    observer.disconnect()
    colors.disconnect()
    query.removeEventListener('change',schedule)
    lens?.dispose()
  }
}
