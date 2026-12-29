import { useEffect, useEffectEvent, useRef, type PointerEvent, type RefObject } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { DRAG_DEAD_ZONE, inwardDrag, isSwipeControl, PAGE_SWIPE_DISTANCE, pageSwipe,
  scrollingVertically, swipeCommit, swipeDistance, swipeOriginAllowed, type SwipeEdge } from './gesture.ts'
import type { DeckOptions } from './deckOptions.ts'
import type { Rating } from './model.ts'
import './card-swipe.css'

type Drag = {
  x:number; y:number; pointer:number; startedAt:number; touch:boolean
  width:number; edge?:SwipeEdge; source:HTMLDivElement
}

type Options = {
  tableCard?:RefObject<HTMLDivElement|null>
  blocked?:()=>boolean
  paper?:boolean
  sensitivity?:DeckOptions['sensitivity']
  start?:()=>void
  move?:(dx:number)=>void
  finish:(left:boolean|null,touch:boolean)=>void
}

// The card and the tablet margins share a single pointer and a single release.
// Keep the threshold tied to the card width even on a wide landscape tablet.
export function useCardSwipe({tableCard,blocked,paper,sensitivity,start,move,finish}:Options) {
  const drag=useRef<Drag|null>(null)
  const suppress=useRef(false)

  function end(left:boolean|null,tapped=false) {
    const active=drag.current
    if(!active)return
    drag.current=null
    suppress.current=!tapped
    if(active.edge){
      active.source.style.removeProperty('--pull')
      active.source.style.removeProperty('--origin')
      active.source.removeAttribute('data-pulling')
      active.source.removeAttribute('data-armed')
    }
    finish(left,active.touch)
  }
  const cancel=()=>end(null)
  const interrupt=useEffectEvent(cancel)
  useEffect(()=>{
    window.addEventListener('resize',interrupt)
    window.addEventListener('blur',interrupt)
    return ()=>{
      window.removeEventListener('resize',interrupt)
      window.removeEventListener('blur',interrupt)
    }
  },[])

  function onPointerDown(e:PointerEvent<HTMLDivElement>) {
    if(drag.current||!e.isPrimary||e.button!==0||blocked?.()||isSwipeControl(e.target))return
    let source=e.currentTarget
    const card=tableCard?.current
    if(tableCard){
      // The study table delegates once. Capture on the card for tap-to-flip,
      // on the arrow for an inward pull, or on the table for either direction.
      if(!card||!(e.target instanceof Element)||e.target.closest('dialog'))return
      const arrow=e.target.closest<HTMLDivElement>('.swipe-edge')
      if(card.contains(e.target))source=card
      else if(arrow)source=arrow
      else {
        if(e.target!==source&&!e.target.closest('.felt'))return
        if(!getComputedStyle(source).getPropertyValue('--swipe-blank'))return
      }
    }
    const edge=source.dataset.edge as SwipeEdge|undefined
    const touch=!!edge||e.pointerType==='touch'||(!!card&&source!==card)
    suppress.current=touch&&!swipeOriginAllowed(e.clientX,window.innerWidth,window.visualViewport?.scale)
    if(suppress.current)return
    const width=card?.clientWidth??(edge?source.parentElement!.clientWidth:source.clientWidth)
    drag.current={x:e.clientX,y:e.clientY,pointer:e.pointerId,startedAt:performance.now(),touch,width,edge,source}
    if(edge){
      // WebKit can otherwise start a selection when a mouse drag crosses
      // from the margin into the paper. Leave native touch panning alone.
      if(e.pointerType==='mouse')e.preventDefault()
      source.style.setProperty('--origin',e.clientY-source.getBoundingClientRect().top+'px')
    }
    source.setPointerCapture(e.pointerId)
    start?.()
  }

  function accepts(active:Drag,dx:number,dy:number,release=false) {
    if(paper)return pageSwipe(dx,dy)
    // A flick counts only on release. The highlighted state indicates that
    // holding here and lifting, even slowly, will commit the action.
    const elapsed=release?performance.now()-active.startedAt:Infinity
    return swipeCommit(dx,dy,active.width,elapsed,active.touch?sensitivity:'normal')
  }

  function onPointerMove(e:PointerEvent<HTMLDivElement>) {
    const active=drag.current
    if(!active||active.pointer!==e.pointerId)return
    const dx=e.clientX-active.x,dy=e.clientY-active.y
    if(scrollingVertically(dx,dy)){cancel();return}
    const travel=inwardDrag(dx,active.edge)
    if(active.edge){
      const distance=paper?PAGE_SWIPE_DISTANCE:swipeDistance(active.width,sensitivity)
      const progress=Math.min(1,Math.max(0,Math.abs(travel)-DRAG_DEAD_ZONE)/(distance-DRAG_DEAD_ZONE))
      active.source.style.setProperty('--pull',String(progress))
      active.source.toggleAttribute('data-pulling',progress>0)
      active.source.toggleAttribute('data-armed',accepts(active,travel,dy))
    }
    move?.(travel)
  }

  function onPointerUp(e:PointerEvent<HTMLDivElement>) {
    const active=drag.current
    if(!active||active.pointer!==e.pointerId)return
    const dx=inwardDrag(e.clientX-active.x,active.edge),dy=e.clientY-active.y
    const commit=accepts(active,dx,dy,true)
    end(commit?dx<0:null,!active.edge&&Math.abs(dx)<=6&&Math.abs(dy)<=6)
  }

  function lost(e:PointerEvent<HTMLDivElement>) {
    if(drag.current?.pointer===e.pointerId)cancel()
  }

  return {drag,suppress,cancel,handlers:{onPointerDown,onPointerMove,onPointerUp,onPointerCancel:lost,onLostPointerCapture:lost}}
}

type Hint={label:string; tone?:Rating}
type Edges={
  handlers?:ReturnType<typeof useCardSwipe>['handlers']
  rightward?:Hint
  leftward:Hint
}

// Drag-only affordances. All actions also have real buttons below the cards.
export function SwipeEdges({handlers,rightward,leftward}:Edges) {
  return <>
    {rightward&&<div className="swipe-edge" data-edge="left" data-tone={rightward.tone} aria-hidden="true" {...handlers}>
      <span><b>{rightward.label}</b><ChevronRight size={19}/></span>
    </div>}
    <div className="swipe-edge" data-edge="right" data-tone={leftward.tone} aria-hidden="true" {...handlers}>
      <span><b>{leftward.label}</b><ChevronLeft size={19}/></span>
    </div>
  </>
}
