// The renderer previews a choice. Only the native link/button commits it.
export type GlassGesture = {
  press(event:PointerEvent, item:HTMLElement):boolean
  move(event:PointerEvent, item:HTMLElement):void
  release(choose:boolean):void
}

type Bounds = Pick<DOMRect,'left'|'right'|'top'|'bottom'>

// Distance to the actual hit boxes handles unequal widths, gaps and wrapped
// rows. Keep the old choice for a few pixels around a shared boundary.
export function snapIndex(boxes:readonly Bounds[],x:number,y:number,previous=-1) {
  const distance=(b:Bounds)=>Math.hypot(Math.max(0,b.left-x,x-b.right),Math.max(0,b.top-y,y-b.bottom))
  let best=previous, nearest=boxes[previous]?distance(boxes[previous])-3:Infinity
  for(let i=0;i<boxes.length;i++){
    const d=distance(boxes[i])
    if(d<nearest){nearest=d;best=i}
  }
  return best
}

export function snapSwitch(start:boolean,dx:number,travel:number,preview:number|null) {
  const offset=(start?travel:0)+dx-travel/2
  if(Math.abs(offset)<1.5)return preview??Number(start)
  return Number(offset>0)
}
