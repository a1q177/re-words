import { artSize } from './optics.ts'

// Both lenses sample their own background canvas. Keep its details stable
// across word changes and redraw only when the layout or palette changes.
export function drawWallpaper(canvas:HTMLCanvasElement,scene:'plan'|'deck'='plan') {
  const w=canvas.clientWidth,h=canvas.clientHeight
  const c=canvas.getContext('2d')
  if(!w||!h||!c)return false
  const style=getComputedStyle(canvas)
  const colors=['sky','lake','ridge','treeline','mist','sun'].map(name=>
    style.getPropertyValue('--'+name).trim().replace(/^#(.)(.)(.)$/,'#$1$1$2$2$3$3'))
  if(!colors.every(color=>/^#[a-f0-9]{6}$/i.test(color)))return false
  const [sky,lake,ridge,pine,mist,sun]=colors
  const dark=document.documentElement.dataset.scheme==='dark'
  const size=artSize(w,h,devicePixelRatio)
  canvas.width=size.width
  canvas.height=size.height
  const W=1120,H=320,shore=216
  const deck=scene==='deck',mobile=w<520
  const height=deck?h*.76:mobile?Math.max(138,h-50):h
  const bottom=H*h/height
  // Leave water below the deck for the controls. Crop the sides in portrait
  // so that the trees and the sun keep their proportions on a narrow screen.
  const span=deck?Math.min(W,Math.max(480,720*w/h)):W
  const left=(W-span)/2
  c.scale(size.width/span,size.height/bottom)
  c.translate(-left,0)
  const aspect=bottom*w/(span*h)
  let seed=9479
  const random=()=>((seed=seed*16807%2147483647)/2147483647)
  const ramp=(gradient:CanvasGradient,...stops:string[])=>{
    stops.forEach((stop,i)=>gradient.addColorStop(i/(stops.length-1),stop))
    return gradient
  }
  const vertical=(top:number,bottom:number,...stops:string[])=>ramp(c.createLinearGradient(0,top,0,bottom),...stops)
  c.fillStyle=vertical(0,shore,dark?sky:deck?ridge:lake,dark||deck?lake:sky,mist)
  c.fillRect(0,0,W,bottom)
  const shade=dark?'#050f20':'#102c4a'
  if(deck){
    c.fillStyle=vertical(0,155,shade+'f5',shade+'c9',shade+'40',shade+'00')
    c.fillRect(0,0,W,155)
  }
  // Put the light in the margin beside the card, away from the counter.
  const narrow=deck&&w<720
  const portrait=deck&&w<h
  const sunX=deck?left+span*(narrow ? .064 : portrait ? .12 : .18):w<320?690:mobile?665:656
  const sunY=deck?(narrow?120:97):mobile?70:104
  if(dark){
    for(let i=0;i<82;i++){
      const x=random()*W,y=random()*134,r=.35+random()**3
      c.fillStyle=i%3?'#ebfaff80':'#fff9d9cf'
      c.fillRect(x,y,r/aspect,r)
    }
  }else if(!deck){
    const cloud=new Path2D('M0 18 Q14 13 31 14 Q39 6 49 10 C55 -1 83 -4 89 7 Q103 6 108 13 L145 17 Q70 21 0 18')
    c.fillStyle=vertical(8,110,'#ffffffb0','#fff5dd55')
    for(const [x,y,k] of [[400,54,.8],[713,37,.55],[908,26,1],[1010,46,.56]]){
      c.save()
      c.translate(x,y)
      c.scale(k*1.22,k)
      c.fill(cloud)
      c.restore()
    }
  }
  c.save()
  c.translate(sunX,sunY)
  c.scale(1/aspect,1)
  c.fillStyle=ramp(c.createRadialGradient(0,0,12,0,0,narrow?58:deck?100:175),dark?mist+'ab':sun+'ee',dark?mist+'29':sun+'62',sun+'00')
  c.fillRect(-175,-175,350,350)
  c.fillStyle=dark?'#fff5cb':'#fffcdf'
  c.beginPath()
  c.arc(0,0,narrow?10:deck?15:mobile?20:24,0,Math.PI*2)
  c.fill()
  c.restore()

  // Each contour is sampled once. The same points paint the reflection and
  // locate the trees on the near bank, without reading pixels from the canvas.
  const mountain=(profile:number[],tone:string,opacity:number,trees=0)=>{
    const points:number[]=[]
    const step=3
    for(let x=0;x<W+step;x+=step){
      const pos=Math.min(1,x/W)*(profile.length-1)
      const i=Math.min(profile.length-2,Math.floor(pos)),t=pos-i
      const height=profile[i]+(profile[i+1]-profile[i])*t
      points.push(height+Math.sin(x*.054)*2.8+Math.cos(x*.13)*1.4+(random()-.5)*3.6)
    }
    c.save()
    c.globalAlpha=opacity
    c.beginPath()
    c.moveTo(0,shore)
    points.forEach((y,i)=>c.lineTo(i*step,y))
    c.lineTo(W,shore)
    c.fillStyle=vertical(Math.min(...profile),shore,tone,tone+'ae')
    c.fill()
    if(trees){
      c.fillStyle=tone
      c.beginPath()
      points.forEach((y,i)=>{
        if(y>shore-4)return
        const x=i*step,h=trees*(.14+random()**3),r=h*.19/aspect
        c.moveTo(x-r,y+2)
        if(h>9){
          c.lineTo(x-r*.43,y-h*.39)
          c.lineTo(x-r*.78,y-h*.29)
          c.lineTo(x-r*.23,y-h*.64)
          c.lineTo(x-r*.47,y-h*.55)
        }
        c.lineTo(x,y-h)
        if(h>9){
          c.lineTo(x+r*.56,y-h*.54)
          c.lineTo(x+r*.29,y-h*.62)
          c.lineTo(x+r*.77,y-h*.31)
          c.lineTo(x+r*.45,y-h*.39)
        }
        c.lineTo(x+r,y+2)
      })
      c.fill()
    }
    c.restore()
  }
  mountain([120,108,82,136,97,137,105,145,102,161,139,111,134,84,104,51,94],ridge,.42)
  c.fillStyle=deck?mist+'4d':dark?mist+'55':'#fffdf6bb'
  c.fill(new Path2D('M511 132L560 98L608 142L567 118L558 110L551 126L552 115L530 130L537 120Z M996 92L1050 51L1106 86L1069 70L1051 57L1062 85L1047 64L1028 93L1037 70Z'))
  mountain([114,96,125,139,126,151,133,153,170,145,165,144,114,149,98,118,83],ridge,.47)
  mountain([215,198,154,152,137,169,144,180,186,202,189,157,163,126,142],ridge,.68)
  c.fillStyle=vertical(143,shore,mist+'00',mist+'96')
  c.fillRect(0,143,W,shore-143)
  mountain([182,172,168,164,181,174,187,199,209,222,227,225,229,235],pine,.63,10)
  mountain([228,227,230,227,226,229,228,227,224,210,195,186,151,128],pine,.76,21)
  mountain([232,232,230,230,232,232,230,230,230,230,228,212,198,168],pine,.96,36)

  // Mirror the mountains softly below the waterline. Keep fine texture and
  // silhouettes on the right so long book titles have a quiet background.
  c.save()
  c.translate(0,shore)
  c.scale(1,-(bottom-shore)/shore)
  c.globalAlpha=.52
  c.drawImage(canvas,0,0,size.width,size.height*shore/bottom,left,-shore,span,shore)
  c.restore()
  c.fillStyle=vertical(shore,bottom,lake+'36',lake+'9c',ridge+'be')
  c.fillRect(0,shore,W,bottom-shore)
  for(let i=0;i<190;i++){
    const y=random()**1.35*102,x=random()*W
    c.fillStyle=(i%5?mist:ridge)+(i%3?'49':'95')
    c.fillRect(x,shore+2+y,random()*33+3,random()*.7+.5)
    if(i%2===0){
      c.fillStyle=i%4?sun+'b3':'#fff9d6ed'
      c.fillRect(sunX+(random()-.5)*(38+y*.66),shore+y,random()*16+2,1.2)
    }
  }
  // A small sail and its reflection give a sense of distance.
  c.save()
  c.translate(deck?sunX+span*(narrow ? -.02 : .06):mobile?689:666,deck?255:mobile?251:265)
  const sail=narrow ? .46 : deck ? .7 : 1
  c.scale(sail/aspect,sail)
  c.fillStyle=pine
  c.fill(new Path2D('M-16 -3 L17 -3 L10 1 H-11 Z'))
  c.fillRect(1,-39,1,37)
  c.fillStyle='#ff8c44'
  c.fill(new Path2D('M1 -39 L-10 -37 L1 -34Z'))
  c.fillStyle='#fffdf3'
  c.fill(new Path2D('M0 -37 L0 -6 H-15 Q-4 -21 0 -37 M4 -27 Q10 -17 15 -6 H4 Z'))
  c.fillStyle=mist+'c7'
  c.fillRect(-19,3,38,1.5)
  c.fillRect(-12,7,20,1.5)
  c.fillRect(-4,11,11,1.2)
  c.restore()
  const flock=narrow||portrait?[]:deck?[[sunX+51,91,.64],[sunX+72,83,.42],[sunX+88,100,.33]]:
    mobile?[[573,43,.58],[608,35,.39]]:[[575,71,.85],[606,61,.58],[591,92,.46],[732,100,.38]]
  for(const [x,y,k] of flock){
    c.save()
    c.translate(x,y)
    c.scale(k/aspect,k)
    c.fillStyle=pine+'cc'
    c.fill(new Path2D('M-12 -5 Q-5 -5 0 -1 Q4 -7 12 -8 Q5 -5 0 3 Q-5 -2 -12 -5'))
    c.restore()
  }
  if(deck){
    // Shade the controls in the same image the lens sees.
    const dusk=c.createLinearGradient(0,0,0,bottom)
    for(const [y,alpha] of [[0,'72'],[.15,'55'],[.22,'08'],[.52,'14'],[.63,'52'],[.78,'dc'],[1,'fc']] as const)
      dusk.addColorStop(y,shade+alpha)
    c.fillStyle=dusk
  }else{
    c.fillStyle=ramp(c.createLinearGradient(0,0,mobile?798:705,0),sky+'ff',sky+'f6',sky+'eb',sky+'c9',sky+'42',sky+'00')
  }
  c.fillRect(0,0,W,bottom)
  return true
}
