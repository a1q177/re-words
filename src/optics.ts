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

// One small, static lens for touch devices. Use the same circular bevel as the
// shader, sampling inwards along the normal of the nearest edge or corner.
// The geometry only depends on the canvas shape and optics, so keep a small
// cache of its source-pixel map. Redrawing a card or panel on resize then
// skips the per-pixel sqrt/sign/floor work and only copies pixels.
const lensMaps=new Map<string,Int32Array>()
const LENS_MAP_LIMIT=8

function lensMap(width:number,height:number,radius:number,depth:number,bend:number,zoom:number) {
  const key=[width,height,radius,depth,bend,zoom].join('/')
  const cached=lensMaps.get(key)
  if(cached){
    lensMaps.delete(key)
    lensMaps.set(key,cached)
    return cached
  }
  const map=new Int32Array(width*height)
  const cx=width/2,cy=height/2
  for(let y=0,i=0;y<height;y++){
    const dy=y+.5-cy,ny=Math.max(0,Math.abs(dy)-cy+radius)
    for(let x=0;x<width;x++,i++){
      const dx=x+.5-cx,nx=Math.max(0,Math.abs(dx)-cx+radius)
      const distance=Math.sqrt(nx*nx+ny*ny)
      const t=Math.min(1,Math.max(0,(radius-distance)/depth))
      const pull=distance && t<1 ? bend*(1-Math.sqrt(t*(2-t)))/distance : 0
      const u=Math.floor(cx+(dx-Math.sign(dx)*nx*pull)/zoom)
      const v=Math.floor(cy+(dy-Math.sign(dy)*ny*pull)/zoom)
      map[i]=u>=0&&u<width&&v>=0&&v<height ? (v*width+u)*4 : -1
    }
  }
  lensMaps.set(key,map)
  if(lensMaps.size>LENS_MAP_LIMIT){
    const oldest=lensMaps.keys().next().value
    if(oldest!==undefined)lensMaps.delete(oldest)
  }
  return map
}

export function bendLens(source:Uint8ClampedArray,width:number,height:number,radius:number,depth:number,bend:number,zoom:number) {
  const pixels=new Uint8ClampedArray(source.length)
  const map=lensMap(width,height,radius,depth,bend,zoom)
  for(let i=0,at=0;i<map.length;i++,at+=4){
    const from=map[i]
    if(from<0)continue
    pixels[at]=source[from]
    pixels[at+1]=source[from+1]
    pixels[at+2]=source[from+2]
    pixels[at+3]=source[from+3]
  }
  return pixels
}
