import { bendLens, lensCrop } from './optics.ts'
import type { createGlassCard } from './glass-card.ts'
import type { GlassEngine, GlassView, stepSpring } from './vendor/liquid-glass/engine.ts'
import { drawWallpaper } from './wallpaper.ts'

type Scene={kind:'plan'|'deck';sky:HTMLCanvasElement}|{kind:'shelf';sky?:undefined}

// A soft reflection of the cover colour, even for a personalised book.
// Nothing needs to read an uploaded image or rasterise the text.
function paintShelf(ctx:CanvasRenderingContext2D,host:HTMLElement,box:DOMRect) {
  const cover=host.querySelector('.volume')
  if(!cover||document.documentElement.dataset.surface!=='glass')return
  const rect=cover.getBoundingClientRect(),style=getComputedStyle(host)
  const x=rect.left+rect.width/2-box.left,y=rect.top+rect.height/2-box.top
  const {width,height}=box
  const light=ctx.createLinearGradient(0,0,width,height*.75)
  light.addColorStop(0,style.getPropertyValue('--wave'))
  light.addColorStop(.37,style.getPropertyValue('--page'))
  light.addColorStop(.84,style.getPropertyValue('--page'))
  light.addColorStop(1,style.getPropertyValue('--aqua'))
  ctx.fillStyle=light
  ctx.fillRect(0,0,width,height)
  const tint=ctx.createRadialGradient(x,y,0,x,y,rect.height*1.45)
  tint.addColorStop(0,getComputedStyle(cover).getPropertyValue('--a'))
  tint.addColorStop(.8,style.getPropertyValue('--page'))
  ctx.save()
  ctx.globalAlpha=.44
  ctx.fillStyle=tint
  ctx.fillRect(0,0,width,height)
  ctx.restore()
}

// Sample the actual picture under the lens, undoing the cover's rotation.
// Both elements scroll together, so the crop is independent of page scroll.
function measure(sky:Scene['sky'],host:HTMLElement) {
  const box=host.getBoundingClientRect(),backdrop=sky?.getBoundingClientRect()??box
  // Shelf canvases sit inside the existing one-pixel tile border.
  const width=sky?host.offsetWidth:host.clientWidth,height=sky?host.offsetHeight:host.clientHeight
  if(!width||!height||!backdrop.width||!backdrop.height)return
  const screenX=box.left+box.width/2,screenY=box.top+box.height/2
  const style=getComputedStyle(host)
  // Read the interpolated angle as a dragged card springs back to the stack.
  const transform=style.transform==='none'?null:new DOMMatrixReadOnly(style.transform)
  const angle=transform?Math.atan2(transform.b,transform.a):0
  const ring=host.classList.contains('today-ring')
  const card=host.matches('.hand,.theme-stack')
  const radius=ring ? width/2 : parseFloat(style.borderTopLeftRadius)
  const depth=radius*(ring ? .37 : card ? .98 : .78)
  const crop=sky&&lensCrop(sky,backdrop,box)
  let painted=false
  return {
    width,height,screenX,screenY,radius,crop,
    bezel:{depth,bend:depth*(card?3.1:2.15),split:card ? .19 : .14,shine:.98,zoom:ring?1.13:card?1.05:1.07},
    paint(back:CanvasRenderingContext2D,_front?:CanvasRenderingContext2D,kept?:boolean){
      // The spring changes the optics, not the underlying pixels.
      if(kept&&painted)return false
      painted=true
      if(!sky||!crop)return paintShelf(back,host,box)
      back.save()
      back.translate(width/2,height/2)
      back.rotate(-angle)
      back.drawImage(sky,...crop,-box.width/2,-box.height/2,box.width,box.height)
      back.restore()
    },
  }
}

function drawStill(sky:HTMLCanvasElement,canvas:HTMLCanvasElement,host:HTMLElement) {
  const shape=measure(sky,host),ctx=canvas.getContext('2d')
  if(!shape||!ctx)return
  const {width,height,radius,bezel,paint}=shape
  // The card's diffuse layer hides subpixels. Bound the cost of CPU readback
  // for large cards on high-DPI screens without reducing text resolution.
  const scale=Math.min(host.classList.contains('hand')?1.25:2,devicePixelRatio)
  canvas.width=Math.round(width*scale)
  canvas.height=Math.round(height*scale)
  canvas.style.cssText=''
  ctx.scale(scale,scale)
  paint(ctx)
  // If canvas readback is disabled, retain the unbent crop and the CSS rim.
  try {
    const image=ctx.getImageData(0,0,canvas.width,canvas.height)
    image.data.set(bendLens(image.data,image.width,image.height,radius*scale,bezel.depth*scale,bezel.bend*scale,bezel.zoom))
    ctx.putImageData(image,0,0)
  } catch { /* Privacy modes can block pixel access. */ }
  host.dataset.glassReady='still'
}

function attachLens(engine:GlassEngine,spring:typeof stepSpring,sky:Scene['sky'],canvas:HTMLCanvasElement,host:HTMLElement,lost:()=>void,card?:ReturnType<typeof createGlassCard>) {
  const ctx=canvas.getContext('2d')
  if(!ctx)return
  const hand=host.classList.contains('hand')
  const panel=card?null:sky?.parentElement
  const lift={x:0,v:0}
  let target=panel?.matches(':hover')?1:0,settled=false,sliding=false
  let shape:ReturnType<typeof measure>
  const view:GlassView={
    canvas,ctx,dirty:true,visible:true,parts:card?['face']:['bend','lit'],
    step(dt){
      if(!view.visible)return false
      settled=!!card||!spring(lift,target,{omega:19,zeta:.68},dt)
      if(sliding||settled&&!target)view.dirty=true
      return sliding||!settled
    },
    lens(refresh){
      if(refresh)shape=measure(sky,host)
      if(!shape)return null
      const dark=document.documentElement.dataset.scheme==='dark'
      if(card)return card(shape,dark)
      const {width,height,radius,screenX,screenY,bezel,paint}=shape
      return {
        left:0,top:0,width,height,screenX,screenY,
        unit:Math.min(1,width/120),cx:width/2,cy:height/2,hx:width/2,
        hy:height/2,radius,bodyX:0,bevel:28,
        color:dark?[.06,.13,.22]:[1,1,1],surface:dark?[.07,.14,.21]:[1,1,1],
        edgeClear:.3,strength:1,cursorLight:true,
        shadow:0,shadowSoftness:20,shadowOffset:11,
        tune:{rim:1.34,inner:.66,frostEdge:.15,mirror:0,saturation:1.15,caustic:1.45},
        border:[1,1,1],borderWidth:1,borderAlpha:dark ? .28 : .57,
        refraction:{
          paint,front:false,bezel:{...bezel,zoom:bezel.zoom+.09*lift.x,bend:bezel.bend*(1+.2*lift.x)},
          refract:44,magnify:0,dispersion:.16,blurCenter:.25,blurEdge:.45,
          frost:.09,blur:.7,
        },
      }
    },
    drawn(){
      if(host.dataset.glassReady!=='live')host.dataset.glassReady='live'
      // Stop responding to pointer motion elsewhere on the page.
      if(!target&&settled&&!sliding)view.visible=false
    },
    lost,
  }
  const refresh=()=>{view.visible=true;view.dirty=true;engine.wake()}
  const enter=()=>{target=1;refresh()}
  const leave=()=>{target=0;refresh()}
  panel?.addEventListener('pointerenter',enter)
  panel?.addEventListener('pointerleave',leave)
  // Both swipe controllers already move .hand via CSS. Follow their writes and
  // the return transition without taking pointer capture or polling at rest.
  const drag=hand?new MutationObserver(refresh):null
  const felt=host.closest('.felt')
  const stack=host.closest<HTMLElement>('.stack')
  const arrived=(event:AnimationEvent)=>{if(event.animationName==='deck-arrive')refresh()}
  const transition=(event:TransitionEvent)=>{
    if(event.target!==host||event.propertyName!=='transform')return
    sliding=event.type==='transitionrun'
    refresh()
  }
  const events=['transitionrun','transitionend','transitioncancel'] as const
  if(drag){
    drag.observe(host,{attributes:true,attributeFilter:['style']})
    felt?.addEventListener('scroll',refresh,{passive:true})
    stack?.addEventListener('animationend',arrived)
    for(const event of events)host.addEventListener(event,transition)
  }
  engine.add(view)
  return {
    refresh,
    dispose(){
      engine.remove(view)
      panel?.removeEventListener('pointerenter',enter)
      panel?.removeEventListener('pointerleave',leave)
      drag?.disconnect()
      felt?.removeEventListener('scroll',refresh)
      stack?.removeEventListener('animationend',arrived)
      for(const event of events)host.removeEventListener(event,transition)
      delete host.dataset.glassReady
    },
  }
}

const motion='(prefers-reduced-motion:no-preference)'
export function showGlassArt(canvas:HTMLCanvasElement,{kind,sky}:Scene) {
  const deck=kind==='deck'
  // Measure the hand, never the turning face (its projected width reaches zero).
  const host=deck?canvas.closest<HTMLElement>('.hand,.theme-stack')!:canvas.parentElement!
  const query=matchMedia(kind==='shelf'?'(min-width:781px) and (hover:hover) and (pointer:fine) and '+motion:motion)
  const root=document.documentElement
  let lens:ReturnType<typeof attachLens>,stopped=false,loading=false,fallback=false
  let frame=0,last='',lastStill=''
  // The engine clears its canvases after reporting a loss. Paint the static
  // lens on the next frame and keep using it through subsequent resizes.
  function useStill(){
    fallback=true
    lastStill=''
    if(!stopped)schedule()
  }
  function update(){
    frame=0
    if(stopped||root.dataset.surface!=='glass')return
    if(sky){
      const key=[sky.clientWidth,sky.clientHeight,devicePixelRatio,root.dataset.scheme,root.dataset.theme].join('/')
      if(key!==last){
        if(!drawWallpaper(sky,kind))return
        last=key
      }
    }
    if(fallback||!query.matches){
      lens?.dispose()
      lens=undefined
      if(sky){
        const cover=host.querySelector('.volume')
        const still=[sky.clientWidth,sky.clientHeight,host.clientWidth,host.clientHeight,devicePixelRatio,root.dataset.scheme,root.dataset.theme,host.className,cover?.className??''].join('/')
        if(still!==lastStill){
          drawStill(sky,canvas,host)
          lastStill=still
        }
      }
      return
    }
    if(lens){lens.refresh();return}
    if(loading)return
    loading=true
    void Promise.all([
      import('./vendor/liquid-glass/engine.ts'),
      kind==='plan'?null:import('./glass-card.ts'),
    ]).then(([{getGlassEngine,stepSpring},material])=>{
      if(stopped||!query.matches)return
      const engine=getGlassEngine()
      if(engine)lens=attachLens(engine,stepSpring,sky,canvas,host,useStill,material?.createGlassCard(sky))
      if(!lens)useStill()
    }).catch(useStill)
      .finally(()=>{loading=false})
  }
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(update)}
  // The first observation runs before paint. Draw the deck then, once, even
  // when a new word remounts the card. Coalesce later resizes into one frame.
  const observer=new ResizeObserver(()=>deck&&!last?update():schedule())
  if(sky)observer.observe(sky)
  observer.observe(host)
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
    delete host.dataset.glassReady
    if(!sky)canvas.width=canvas.height=0
  }
}
