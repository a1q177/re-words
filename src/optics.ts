// An edge-normal displacement map for a rounded rectangle. The middle is flat
// (neutral red and green), only a narrow bevel samples further into the scene.
export function bevelMap(width:number,height:number,corner:number,depth:number) {
  const bytes=new Uint8ClampedArray(width*height*4)
  const hw=width/2, hh=height/2, r=Math.min(hw,hh,corner)
  for(let y=0;y<height;y++) for(let x=0;x<width;x++){
    const u=x+.5-hw,v=y+.5-hh
    const dx=Math.abs(u)-hw+r,dy=Math.abs(v)-hh+r
    const arc=Math.hypot(Math.max(0,dx),Math.max(0,dy))
    const distance=r-arc-Math.min(0,Math.max(dx,dy))
    const t=Math.min(1,Math.max(0,distance/depth))
    const strength=distance<0?0:121*Math.pow(1-t,2)
    const nx=arc?Math.max(dx,0)/arc:Number(dx>=dy)
    const ny=arc?Math.max(dy,0)/arc:Number(dy>dx)
    const i=(y*width+x)*4
    bytes[i]=128-Math.sign(u)*nx*strength
    bytes[i+1]=128-Math.sign(v)*ny*strength
    bytes[i+2]=128
    bytes[i+3]=255
  }
  return bytes
}
