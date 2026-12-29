import type { GlassEngine, GlassView, Rgb } from './vendor/liquid-glass/engine.ts'
import { drawWallpaper } from './wallpaper.ts'

export type Material = 'sheet' | 'control' | 'orb' | 'field'

// The only image behind these surfaces is our own background. Sample its
// visible rectangle directly, so the renderer never needs to read page text,
// photos, or the contents of search fields.
type Kit = typeof import('./vendor/liquid-glass/engine.ts')
function createScene(sky:HTMLCanvasElement,engine:GlassEngine,{stepSpring,SPRINGS}:Kit) {
  const views=new Map<Element,GlassView>()
  let generation=0
  const resize=new ResizeObserver(entries=>{
    for(const {target} of entries){
      const view=views.get(target)
      if(view)view.dirty=true
    }
    engine.wake()
  })
  const visible=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      const view=views.get(target)
      if(!view)continue
      view.visible=isIntersecting
      if(isIntersecting)view.dirty=true
    }
    engine.wake()
  })
  const scroll=()=>{
    for(const view of views.values())if(view.visible)view.repaint=true
    engine.wake()
  }
  addEventListener('scroll',scroll,{passive:true})
  // Re-align with the wallpaper once a page's entrance animation has settled.
  document.addEventListener('animationend',scroll)
  function refresh() {
    generation++
    for(const view of views.values())view.dirty=true
    engine.wake()
  }

  function mount(canvas:HTMLCanvasElement,material:Material) {
    const host=canvas.parentElement!
    const ctx=canvas.getContext('2d')
    if(!ctx)return
    const sheet=material==='sheet',orb=material==='orb',button=material==='control'
    const interactive=button||material==='field'
    const spring={x:0,v:0}
    let sampled='',radius=0,accent:Rgb|undefined
    const wake=()=>engine.wake()
    const events=['pointerenter','pointerleave','focusin','focusout','pointerdown','pointerup','pointercancel']
    if(interactive)for(const event of events)host.addEventListener(event,wake)
    const reset=()=>{delete host.dataset.glassReady}
    const view:GlassView={
      canvas,ctx,visible:false,dirty:true,parts:sheet?['face']:['bend','lit'],
      step(dt,reduce){
        if(!interactive||!view.visible)return false
        if(reduce){
          const changed=spring.x!==0
          spring.x=spring.v=0
          return changed
        }
        const target=host.matches(':active') ? 1 : host.matches(':hover,:focus-within') ? .48 : 0
        return stepSpring(spring,target,SPRINGS.press,dt)
      },
      flash:button?1:0,
      lens(remeasure){
        const rect=host.getBoundingClientRect()
        const pad=2.5*spring.x
        const width=rect.width+2*pad,height=rect.height+2*pad
        const left=rect.left-pad,top=rect.top-pad
        if(!rect.width||!rect.height)return null
        const hx=width/2,hy=height/2
        if(remeasure){
          const style=getComputedStyle(host)
          radius=parseFloat(style.borderTopLeftRadius)
          accent=undefined
          if(button&&host.classList.contains('primary')){
            const [r,g,b]=engine.resolveColor(style.getPropertyValue('--solid').trim()||style.getPropertyValue('--accent').trim())
            accent=[r,g,b]
          }
        }
        const r=sheet?Math.min(radius,hx,hy):Math.min(hx,hy)
        const unit=Math.min(1,Math.min(width,height)/120)
        const dark=document.documentElement.dataset.scheme==='dark'
        const tint:Rgb=dark?[.045,.076,.15]:[1,1,1]
        const depth=Math.min(r*.87,sheet?26:orb?28:14)
        return {
          left:-host.clientLeft-pad,top:-host.clientTop-pad,width,height,unit,
          cx:hx,cy:hy,hx,hy,radius:r,bodyX:0,bevel:Math.min(50,r/unit*(sheet ? .61 : 1)),
          screenX:left+hx,screenY:top+hy,
          color:accent??tint,surface:tint,edgeClear:.2,strength:1,cursorLight:true,
          shadow:0,shadowSoftness:20,shadowOffset:11,
          tune:{rim:1.35,rimWidth:1,inner:.8,frostEdge:.28,saturation:1.12,mirror:0},
          border:[1,1,1],borderWidth:.9,borderAlpha:dark ? .34 : .57,
          face:sheet?{
            dark,gamma:1,lift:dark ? .01 : .33,gain:dark ? .74 : .68,curve:0,saturation:1,
            bezel:depth,pull:Math.min(2.6,180/Math.min(width,height)),split:.23,
            shine:.33,sheen:.56,hairline:.06,hairlineCap:.5,follow:.7,
            shadow:{y:0,sigma:1,alpha:0},
          }:undefined,
          refraction:{
            front:false,
            paint(back,_front,kept){
              const key=[generation,left,top,width,height].join('|')
              if(kept&&sampled===key)return false
              sampled=key
              back.drawImage(sky,-left,-top,sky.clientWidth,sky.clientHeight)
            },
            bezel:sheet?undefined:{depth,bend:depth*(orb ? 3.2 : 3.5),split:.24,shine:.86,zoom:orb ? 1.22 : 1+spring.x*.09},
            refract:44,magnify:0,dispersion:.16,blurCenter:.35,blurEdge:2.2,
            frost:accent ? .95 : dark ? .33 : material==='field' ? .55 : orb ? .35 : .39,
            blur:sheet ? 2.25 : 1,
          },
        }
      },
      drawn:()=>{if(!host.hasAttribute('data-glass-ready'))host.dataset.glassReady=''},
      lost:reset,
    }
    views.set(host,view)
    resize.observe(host)
    visible.observe(host)
    engine.add(view)
    return ()=>{
      if(interactive)for(const event of events)host.removeEventListener(event,wake)
      views.delete(host)
      resize.unobserve(host)
      visible.unobserve(host)
      engine.remove(view)
      reset()
    }
  }
  return {mount,refresh,dispose(){
    removeEventListener('scroll',scroll)
    document.removeEventListener('animationend',scroll)
    resize.disconnect()
    visible.disconnect()
  }}
}
export type Scene=ReturnType<typeof createScene>

// Load the shared WebGL engine only when the glass interface is visible.
export function showWallpaper(sky:HTMLCanvasElement,ready:(scene:Scene)=>void) {
  let scene:Scene|undefined
  let disposed=false,requested=false
  function refresh(){
    if(disposed||document.documentElement.dataset.surface!=='glass'||!drawWallpaper(sky))return
    scene?.refresh()
    if(requested||!window.IntersectionObserver)return
    requested=true
    void import('./vendor/liquid-glass/engine.ts').then(kit=>{
      if(disposed)return
      const engine=kit.getGlassEngine()
      if(!engine)return
      scene=createScene(sky,engine,kit)
      ready(scene)
    }).catch(()=>{ /* CSS and SVG remain active if the GPU or chunk is unavailable. */ })
  }
  const sizing=new ResizeObserver(refresh)
  sizing.observe(sky)
  const style=new MutationObserver(refresh)
  style.observe(document.documentElement,{attributes:true,attributeFilter:['data-scheme','data-theme']})
  return ()=>{
    disposed=true
    sizing.disconnect()
    style.disconnect()
    scene?.dispose()
  }
}
