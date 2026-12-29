// Avoid allocating a full-screen backing store on high-DPI phones and tablets.
export function artSize(w:number,h:number,dpr:number) {
  const scale=Math.min(dpr,2,1800/w,Math.sqrt(960000/(w*h)))
  return {width:Math.max(1,Math.floor(w*scale)),height:Math.max(1,Math.floor(h*scale))}
}

type Rect = Pick<DOMRect,'left'|'top'|'width'|'height'>

// Positions are relative to the plan, so scrolling never invalidates this crop.
export function lensCrop(image:Pick<Rect,'width'|'height'>, backdrop:Rect, box:Rect) {
  const sx=image.width/backdrop.width,sy=image.height/backdrop.height
  return [(box.left-backdrop.left)*sx,(box.top-backdrop.top)*sy,box.width*sx,box.height*sy] as const
}
