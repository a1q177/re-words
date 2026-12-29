import { useLayoutEffect, useRef } from 'react'
import { swipeOriginAllowed } from './gesture.ts'
import './nav-lens.css'

function connect(lens: HTMLSpanElement) {
  const bar = lens.parentElement!
  const selected = bar.querySelector<HTMLAnchorElement>('a[aria-current="page"]')
  if (!selected) return

  // Keep the glass behind the real links. The current page and the tab being
  // previewed are separate until the pointer is released.
  function place(link: HTMLAnchorElement) {
    const { offsetWidth, offsetHeight, offsetLeft, offsetTop } = link
    lens.style.width = offsetWidth+'px'
    lens.style.height = offsetHeight+'px'
    lens.style.setProperty('--nav-x',offsetLeft+'px')
    lens.style.setProperty('--nav-y',offsetTop+'px')
    lens.toggleAttribute('data-ready',offsetWidth > 0)
  }
  const align = () => place(selected)
  align()
  const size = new ResizeObserver(align)
  size.observe(bar)
  size.observe(selected)
  const unbind = bar.classList.contains('mobile-nav') ? enableSlide(bar,lens,selected,place) : undefined
  return () => {
    unbind?.()
    size.disconnect()
    lens.removeAttribute('data-ready')
  }
}

type Slide = {
  id: number; x: number; y: number
  target?: HTMLAnchorElement
  tabs: { link: HTMLAnchorElement; center: number; left:number }[]
}

function enableSlide(bar:HTMLElement, lens:HTMLSpanElement, selected:HTMLAnchorElement, place:(link:HTMLAnchorElement)=>void) {
  let slide: Slide | undefined
  let suppressClick = false
  const finish = (commit: boolean) => {
    const target = slide?.target
    slide = undefined
    if (!target) return
    suppressClick = true
    target.removeAttribute('data-preview')
    bar.removeAttribute('data-sliding')
    bar.style.removeProperty('--nav-flare')
    place(commit ? target : selected)
    if (commit && target !== selected) target.click()
  }
  const cancel = () => finish(false)
  const start = (event: PointerEvent) => {
    if (!event.isPrimary) { cancel(); return }
    suppressClick = false
    if (event.button !== 0 || event.ctrlKey || event.shiftKey || event.altKey || event.metaKey ||
        !(event.target instanceof Element) || !bar.contains(event.target)) return
    const x = event.clientX
    if (!swipeOriginAllowed(x,window.innerWidth,window.visualViewport?.scale)) return
    const tabs = Array.from(bar.querySelectorAll('a'),link=>{
      const rect = link.getBoundingClientRect()
      return {link,center:rect.left+rect.width/2,left:link.offsetLeft}
    })
    slide = {id:event.pointerId, x, y:event.clientY, tabs}
  }
  const move = (event: PointerEvent) => {
    if (!slide || event.pointerId !== slide.id) return
    const {tabs,x,y} = slide
    const dx = Math.abs(event.clientX-x), dy = Math.abs(event.clientY-y)
    if (!slide.target) {
      if (dx < 8 && dy < 8) return
      if (dy * 1.25 >= dx) { slide = undefined; return }
      bar.setPointerCapture(event.pointerId)
      bar.setAttribute('data-sliding','')
    }
    const first = tabs[0].center, last = tabs[tabs.length - 1].center
    const center = Math.max(first, Math.min(event.clientX,last))
    const tab = tabs.reduce((a,b)=>Math.abs(a.center-center) < Math.abs(b.center-center) ? a : b)
    if (slide.target !== tab.link) {
      slide.target?.removeAttribute('data-preview')
      slide.target = tab.link
      tab.link.setAttribute('data-preview','')
    }
    // The mobile tabs share a size. Only translate the lens during a drag,
    // without reading layout after updating the preview styles.
    lens.style.setProperty('--nav-x',tab.left+(center-tab.center)*.84+'px')
    bar.style.setProperty('--nav-flare', Math.round(18+64*(center-first)/(last-first))+'%')
  }
  const end = (event: PointerEvent) => {
    if (!slide || slide.id !== event.pointerId) return
    const {left,right,top,bottom} = bar.getBoundingClientRect()
    finish(event.clientX >= left && event.clientX <= right && event.clientY >= top-12 && event.clientY <= bottom+12)
  }
  const swallow = (event: MouseEvent) => {
    // Only consume the click synthesized after a drag. Tap, keyboard and
    // assistive-technology activation continue to use native anchor behaviour.
    if (suppressClick && event.detail > 0) event.preventDefault()
  }
  const noDrag = (event: Event) => event.preventDefault()
  const lost = (event: PointerEvent) => {
    if (event.target === bar && slide?.id === event.pointerId) cancel()
  }
  window.addEventListener('pointerdown',start)
  bar.addEventListener('pointermove',move)
  window.addEventListener('pointerup',end)
  window.addEventListener('pointercancel',cancel)
  window.addEventListener('blur',cancel)
  bar.addEventListener('lostpointercapture',lost)
  bar.addEventListener('click',swallow,true)
  bar.addEventListener('dragstart',noDrag)
  return () => {
    cancel()
    window.removeEventListener('pointerdown',start)
    bar.removeEventListener('pointermove',move)
    window.removeEventListener('pointerup',end)
    window.removeEventListener('pointercancel',cancel)
    window.removeEventListener('blur',cancel)
    bar.removeEventListener('lostpointercapture',lost)
    bar.removeEventListener('click',swallow,true)
    bar.removeEventListener('dragstart',noDrag)
  }
}

export function NavLens({active}:{active:string}) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(()=>{
    const root = document.documentElement
    let disconnect: (()=>void) | undefined
    const update = () => {
      disconnect?.()
      disconnect = root.dataset.surface === 'glass' ? connect(ref.current!) : undefined
    }
    update()
    const observer = new MutationObserver(update)
    observer.observe(root,{attributes:true,attributeFilter:['data-surface']})
    return () => { observer.disconnect(); disconnect?.() }
  },[active])
  return <span ref={ref} className="nav-lens" data-lens="" aria-hidden="true"/>
}
