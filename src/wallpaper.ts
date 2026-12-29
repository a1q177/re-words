// The wallpaper and the lenses share one picture in viewport coordinates.
// Drawing the ribbons only on resize or a palette change keeps scrolling cheap.
export function drawWallpaper(canvas:HTMLCanvasElement) {
  const w=canvas.clientWidth,h=canvas.clientHeight
  const ctx=canvas.getContext('2d')
  if(!ctx||!w||!h)return false
  const scale=Math.min(devicePixelRatio,2,2400/Math.max(w,h))
  canvas.width=Math.round(w*scale)
  canvas.height=Math.round(h*scale)
  const style=getComputedStyle(canvas)
  // The CSS minifier may shorten a six-digit colour, e.g. #ffffff to #fff.
  const read=(name:string)=>style.getPropertyValue('--'+name).trim()
    .replace(/^#(.)(.)(.)$/,'#$1$1$2$2$3$3')
  const colors=['sky','water','tide','iris','ice','pearl'].map(read)
  if(!colors.every(color=>/^#[a-f0-9]{6}$/i.test(color)))return false
  const [sky,water,tide,iris,ice,pearl]=colors
  const dark=document.documentElement.dataset.scheme==='dark'
  const stops=(brush:CanvasGradient,colors:string[])=>{
    colors.forEach((c,i)=>brush.addColorStop(i/(colors.length-1),c))
    return brush
  }
  const glow=(x:number,y:number,r:number,color:string)=>{
    ctx.fillStyle=stops(ctx.createRadialGradient(x,y,0,x,y,r),[color,color.slice(0,7)+'00'])
    ctx.fillRect(0,0,1440,1000)
  }
  ctx.scale(canvas.width/1440,canvas.height/1000)
  ctx.fillStyle=sky
  ctx.fillRect(0,0,1440,1000)
  ctx.globalAlpha=dark ? .31 : 1
  glow(1340,460,980,iris+'d0')
  glow(790,125,820,ice+'fa')
  glow(120,610,740,water+'68')
  glow(1380,10,610,pearl+'ee')
  glow(450,1020,650,tide+'85')

  // Crop the composition on narrow displays, keeping the main fold behind the progress ring.
  const width=Math.min(1440,Math.max(800,w/h*1180))
  ctx.scale(1440/width,1)
  ctx.translate((width-1440)*.83,0)

  // Long, off-centre elliptical highlights give the folds a rounded, reflective
  // cross section. The narrow bright lines make the refraction visible at rest.
  const fold=(x:number,y:number,rx:number,ry:number,tilt:number,colors:[number,string][])=>{
    ctx.save()
    ctx.translate(x,y)
    ctx.rotate(tilt)
    ctx.scale(rx,ry)
    const band=ctx.createRadialGradient(0,0,0,0,0,1)
    for(const [point,color] of colors)band.addColorStop(point,color)
    ctx.fillStyle=band
    ctx.fillRect(-1,-1,2,2)
    ctx.restore()
  }
  fold(685,-190,1200,1040,-.52,[
    [0,ice+'00'],[.62,ice+'02'],[.72,ice+'45'],[.755,ice+'b6'],[.757,water+'69'],
    [.8,tide+'91'],[.86,water+'99'],[.881,ice+'d9'],[.884,water+'42'],[1,ice+'00'],
  ])
  fold(1680,625,945,730,-.62,[
    [0,iris+'42'],[.42,tide+'78'],[.62,water+'91'],[.68,ice+'e4'],[.683,tide+'ce'],
    [.72,iris+'af'],[.81,pearl+'d7'],[.852,ice+'ec'],[.855,iris+'88'],[.894,tide+'29'],[1,pearl+'00'],
  ])
  fold(990,1080,1360,620,-.45,[
    [0,ice+'00'],[.41,water+'6c'],[.56,tide+'7b'],[.69,iris+'8e'],[.76,ice+'9a'],
    [.785,ice+'ed'],[.79,tide+'b2'],[.83,water+'9d'],[.865,ice+'ec'],[.871,water+'87'],[1,ice+'00'],
  ])
  fold(278,1195,1090,440,-.37,[
    [0,ice+'4f'],[.58,ice+'7d'],[.8,water+'52'],[.86,ice+'d2'],[.865,tide+'52'],[1,water+'00'],
  ])
  return true
}
