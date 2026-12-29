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
export function bendLens(source:Uint8ClampedArray,width:number,height:number,radius:number,depth:number,bend:number,zoom:number) {
  const pixels=new Uint8ClampedArray(source.length)
  const cx=width/2,cy=height/2
  for(let y=0,i=0;y<height;y++){
    const dy=y+.5-cy,ny=Math.max(0,Math.abs(dy)-cy+radius)
    for(let x=0;x<width;x++,i+=4){
      const dx=x+.5-cx,nx=Math.max(0,Math.abs(dx)-cx+radius)
      const distance=Math.sqrt(nx*nx+ny*ny)
      const t=Math.min(1,Math.max(0,(radius-distance)/depth))
      const pull=distance && t<1 ? bend*(1-Math.sqrt(t*(2-t)))/distance : 0
      const u=Math.floor(cx+(dx-Math.sign(dx)*nx*pull)/zoom)
      const v=Math.floor(cy+(dy-Math.sign(dy)*ny*pull)/zoom)
      const at=(v*width+u)*4
      pixels[i]=source[at]
      pixels[i+1]=source[at+1]
      pixels[i+2]=source[at+2]
      pixels[i+3]=source[at+3]
    }
  }
  return pixels
}
