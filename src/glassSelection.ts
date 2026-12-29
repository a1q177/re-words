// The renderer previews a choice. Only the native link/button commits it.
export const activeGlassItem = ':scope > :is(a[aria-current="page"],button[aria-pressed=true],button[role=radio][aria-checked=true])'
export const glassItem = ':is(a[href],button[aria-pressed],button[role=radio])'

export type GlassGesture = {
  press(event:PointerEvent, item:HTMLElement):boolean
  move(event:PointerEvent, item:HTMLElement):void
  followY?(center:number,drawn:(center:number)=>void):void
  release(choose:boolean,center?:number):void
}

type Bounds = Pick<DOMRect,'left'|'right'|'top'|'bottom'>

// The grab point can be anywhere on the row. Start the glass at its centre
// and ease towards each neighbour without jumping as we cross the midpoint.
export function sidebarCenter(centers:readonly number[],start:number,dy:number) {
  const y=centers[start]+dy
  if(y<=centers[0])return centers[0]
  for(let i=1;i<centers.length;i++){
    if(y>=centers[i])continue
    const span=centers[i]-centers[i-1]
    const t=(y-centers[i-1])/span
    // A pull of about four pixels between the standard 57px rows.
    return y-.07*span*Math.sin(2*Math.PI*t)
  }
  return centers[centers.length-1]
}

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
