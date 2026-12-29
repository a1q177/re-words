import { Suspense, useLayoutEffect, useRef, type RefObject } from 'react'
import { GlassLayer, lazyGlass } from './GlassControls.tsx'
import { useGlassPalette, useGlassSurface } from './GlassEffects.tsx'
import { activeGlassItem, glassItem, sidebarCenter, snapIndex, type GlassGesture } from './glassSelection.ts'
import { swipeOriginAllowed } from './gesture.ts'
import './nav-lens.css'

const GlassLens=lazyGlass(()=>import('./vendor/liquid-glass/glass-lens.tsx').then(m=>m.GlassLens))
const MobileGlass=lazyGlass(()=>import('./vendor/liquid-glass/glass-tab-bar.tsx').then(m=>m.MobileGlass))
type GestureRef=RefObject<GlassGesture|null>

function connect(lens: HTMLSpanElement, gesture:GestureRef) {
  const bar = lens.parentElement!
  const selected = bar.querySelector<HTMLElement>(activeGlassItem)
  if (!selected) return

  // Keep the glass behind the real links. The current page and the tab being
  // previewed are separate until the pointer is released.
  function place(link: HTMLElement,center?:number) {
    const { offsetWidth, offsetHeight, offsetLeft, offsetTop } = link
    const { style } = lens
    const x = offsetLeft+'px', y = (center==null?offsetTop:center-offsetHeight/2)+'px'
    const moved = style.getPropertyValue('--nav-w') && offsetWidth && (style.getPropertyValue('--nav-x')!==x || style.getPropertyValue('--nav-y')!==y)
    style.setProperty('--nav-w',offsetWidth+'px')
    style.setProperty('--nav-h',offsetHeight+'px')
    style.setProperty('--nav-x',x)
    style.setProperty('--nav-y',y)
    lens.toggleAttribute('data-ready',offsetWidth > 0)
    return moved
  }
  const align = () => place(selected)
  const travel = align()
  if (travel && !bar.querySelector('canvas') && !matchMedia('(prefers-reduced-motion:reduce)').matches) {
    const vertical = bar.classList.contains('desktop-nav')
    lens.animate([
      { scale:'1' },
      { scale:vertical ? '1.02 1.24' : '1.12 1.09', offset:.27 },
      { scale:vertical ? '1.01 .96' : '.97 1.02', offset:.67 },
      { scale:'1' },
    ],{duration:430,easing:'ease-out'})
  }
  const size = window.ResizeObserver && new ResizeObserver(align)
  size?.observe(bar)
  for (const item of bar.querySelectorAll(':scope > a,:scope > button')) size?.observe(item)
  const unbind = enableSlide(bar,selected,place,gesture)
  return () => {
    unbind()
    size?.disconnect()
    lens.removeAttribute('data-ready')
  }
}

const disabled=':disabled,[aria-disabled="true"],[data-disabled]'
type Slide = {
  id:number; x:number; y:number; dragging:boolean
  items:HTMLElement[]; boxes:DOMRect[]; bounds:DOMRect; over:number
  motion:GlassGesture|null
  sidebar?:{centers:number[];start:number;moved:boolean;drawn:(center:number)=>void}
}

function enableSlide(bar:HTMLElement,selected:HTMLElement,place:(item:HTMLElement,center?:number)=>void,gesture:GestureRef) {
  const mobile=bar.classList.contains('mobile-nav')
  const vertical=bar.classList.contains('desktop-nav')
  let slide:Slide|undefined
  let suppressClick=false

  function mark(s:Slide,next:number) {
    if(next!==s.over){
      s.items[s.over].removeAttribute('data-preview')
      s.over=next
      s.items[next].setAttribute('data-preview','')
    }
  }
  function preview(e:PointerEvent,s:Slide) {
    const motion=s.motion===gesture.current?s.motion:null
    if(s.sidebar){
      const {centers,start,drawn}=s.sidebar
      if(Math.abs(e.clientY-s.y)>=5)s.sidebar.moved=true
      const y=sidebarCenter(centers,start,e.clientY-s.y)
      if(motion?.followY)motion.followY(y,drawn)
      else {
        drawn(y)
        place(s.items[s.over],y)
      }
      return
    }
    mark(s,snapIndex(s.boxes,e.clientX,e.clientY,s.over))
    if(motion)motion.move(e,s.items[s.over])
    else place(s.items[s.over])
  }
  function finish(commit:boolean) {
    if(!slide)return
    const {items,over,motion,dragging,sidebar}=slide
    const target=items[over]
    slide=undefined
    window.removeEventListener('pointermove',move)
    window.removeEventListener('pointerup',end)
    window.removeEventListener('pointercancel',cancel)
    window.removeEventListener('pointerdown',second,true)
    window.removeEventListener('blur',cancel)
    window.removeEventListener('resize',cancel)
    const choose=commit&&bar.contains(target)&&!target.matches(disabled)
    if(motion && motion===gesture.current)motion.release(choose,sidebar?.centers[over])
    target.removeAttribute('data-preview')
    bar.removeAttribute('data-sliding')
    suppressClick=dragging||!choose
    place(choose?target:selected)
    // Taps and keyboard activation keep their native click. A captured
    // drag produces just one activation, even if the finger crossed many tabs.
    if(choose && dragging && target!==selected)target.click()
  }
  function cancel(){finish(false)}
  function second(e:PointerEvent){if(e.pointerId!==slide?.id)cancel()}
  function start(e:PointerEvent) {
    if(!e.isPrimary||e.button!==0||e.ctrlKey||e.shiftKey||e.altKey||e.metaKey)return
    suppressClick=false
    const gap=vertical&&e.target===bar
    if(!gap&&(!(e.target instanceof Element)||!e.target.closest(glassItem)))return
    if(mobile&&!swipeOriginAllowed(e.clientX,window.innerWidth,window.visualViewport?.scale))return
    const items=[...bar.querySelectorAll<HTMLElement>(':scope > '+glassItem)]
      .filter(el=>!el.matches(disabled)&&el.offsetWidth&&el.offsetHeight)
    const boxes=items.map(el=>el.getBoundingClientRect())
    const over=gap?snapIndex(boxes,e.clientX,e.clientY):items.findIndex(el=>el.contains(e.target as Node))
    if(over<0)return
    const bounds=bar.getBoundingClientRect()
    const motion=gesture.current?.press(e,items[over])?gesture.current:null
    slide={id:e.pointerId,x:e.clientX,y:e.clientY,dragging:false,items,boxes,bounds,over,motion}
    if(vertical){
      const s=slide
      s.sidebar={
        centers:boxes.map(box=>box.top+box.height/2-bounds.top),
        start:over,
        moved:false,
        // A spring can lag the pointer. Preview and commit the row under
        // the centre of the frame that is actually on screen.
        drawn(center){
          mark(s,snapIndex(boxes,bounds.left+bounds.width/2,bounds.top+center,s.over))
        },
      }
    }
    items[over].setAttribute('data-preview','')
    bar.setAttribute('data-sliding','')
    if(!motion)place(items[over])
    window.addEventListener('pointermove',move)
    window.addEventListener('pointerup',end)
    window.addEventListener('pointercancel',cancel)
    window.addEventListener('pointerdown',second,true)
    window.addEventListener('resize',cancel)
    window.addEventListener('blur',cancel)
  }
  function move(e:PointerEvent) {
    if(!slide||e.pointerId!==slide.id)return
    if(!slide.dragging){
      if(Math.hypot(e.clientX-slide.x,e.clientY-slide.y)<5)return
      slide.dragging=true
      bar.setPointerCapture(e.pointerId)
    }
    preview(e,slide)
  }
  function end(e:PointerEvent) {
    if(!slide||e.pointerId!==slide.id)return
    if(slide.sidebar&&slide.dragging){
      finish(slide.sidebar.moved)
      return
    }
    const {left,right,top,bottom}=slide.bounds
    const inside=e.clientX>=left-8&&e.clientX<=right+8&&e.clientY>=top-10&&e.clientY<=bottom+10
    if(inside && slide.dragging)preview(e,slide)
    finish(inside&&(!vertical||e.target!==bar))
  }
  function swallow(e:MouseEvent) {
    if(!suppressClick||!e.detail)return
    suppressClick=false
    e.preventDefault()
    e.stopPropagation()
  }
  const noDrag=(e:Event)=>e.preventDefault()
  const lost=(e:PointerEvent)=>{if(e.target===bar&&slide?.id===e.pointerId)cancel()}
  bar.addEventListener('pointerdown',start)
  bar.addEventListener('lostpointercapture',lost)
  bar.addEventListener('click',swallow,true)
  bar.addEventListener('dragstart',noDrag)
  return ()=>{
    cancel()
    bar.removeEventListener('pointerdown',start)
    bar.removeEventListener('lostpointercapture',lost)
    bar.removeEventListener('click',swallow,true)
    bar.removeEventListener('dragstart',noDrag)
  }
}

export function NavLens({active,mobile=false,surface='liquid'}:{
  active:string|number|boolean|undefined;mobile?:boolean;surface?:'liquid'|'hybrid'
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const gesture=useRef<GlassGesture|null>(null)
  const palette=useGlassPalette(mobile)
  const glass=useGlassSurface()
  useLayoutEffect(()=>{
    if(!palette||(!mobile&&surface!=='hybrid'))return
    const bar=ref.current!.parentElement!
    bar.dataset.glassHost=mobile?'navigation':'tabs'
    return ()=>{delete bar.dataset.glassHost}
  },[mobile,palette,surface])
  useLayoutEffect(()=>{
    const lens=ref.current!
    if(!glass){ lens.removeAttribute('style'); return }
    return connect(lens,gesture)
  },[active,glass])
  return <>
    {palette && <Suspense fallback={null}>
      {!mobile && surface==='hybrid' && <GlassLayer key={palette} surface="hybrid" swell={false} backdrop=".panel"/>}
      {mobile ? <MobileGlass active={String(active)} palette={palette} gesture={gesture} pillRef={ref}/>
        : <GlassLens gesture={gesture} value={active==null?null:String(active)} palette={palette} surface={surface}/>}
    </Suspense>}
    <span ref={ref} className="nav-lens" data-lens="" data-glass-highlight="" aria-hidden="true"/>
  </>
}
