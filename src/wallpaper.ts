import { artSize } from './optics.ts'

// A single, local picture behind the plan, independent of the page scroll offset.
// The same illustration is used for a whole visit, including the reflected details.
export function drawWallpaper(canvas:HTMLCanvasElement) {
  const w=canvas.clientWidth,h=canvas.clientHeight
  const c=canvas.getContext('2d')
  if(!w||!h||!c)return false
  const style=getComputedStyle(canvas)
  const colors=['sky','lake','ridge','pine','mist','sun'].map(name=>
    style.getPropertyValue('--'+name).trim().replace(/^#(.)(.)(.)$/,'#$1$1$2$2$3$3'))
  if(!colors.every(color=>/^#[a-f0-9]{6}$/i.test(color)))return false
  const [sky,lake,ridge,pine,mist,sun]=colors
  const dark=document.documentElement.dataset.scheme==='dark'
  const size=artSize(w,h,devicePixelRatio)
  canvas.width=size.width
  canvas.height=size.height
  const W=1120,H=320,shore=216
  const mobile=w<520
  const height=mobile?Math.max(138,h-50):h
  const bottom=H*h/height
  c.scale(size.width/W,size.height/H*height/h)
  const aspect=H*w/(W*height)
  let seed=9479
  const random=()=>((seed=seed*16807%2147483647)/2147483647)
  const ramp=(gradient:CanvasGradient,...stops:string[])=>{
    stops.forEach((stop,i)=>gradient.addColorStop(i/(stops.length-1),stop))
    return gradient
  }
  const vertical=(top:number,bottom:number,...stops:string[])=>ramp(c.createLinearGradient(0,top,0,bottom),...stops)
  c.fillStyle=vertical(0,shore,sky,lake,mist)
  c.fillRect(0,0,W,bottom)
  const sunX=mobile?740:685,sunY=mobile?105:111
  c.save()
  c.translate(sunX,sunY)
  c.scale(1/aspect,1)
  c.fillStyle=ramp(c.createRadialGradient(0,0,0,0,0,152),sun+'e6',sun+'50',sun+'00')
  c.fillRect(-152,-152,304,304)
  c.fillStyle=dark?'#fff5cb':'#fffcdf'
  c.beginPath()
  c.arc(0,0,22,0,Math.PI*2)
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
        const x=i*step,h=trees*(.14+random()**3),r=h*.18/aspect
        c.moveTo(x-r,y+2)
        c.lineTo(x,y-h)
        c.lineTo(x+r,y+2)
      })
      c.fill()
    }
    c.restore()
  }
  mountain([120,108,82,136,97,137,105,145,121,162,136,111,134,84,104,67,94],ridge,.38)
  mountain([114,96,125,139,126,151,133,153,170,145,165,144,114,149,98,118,83],ridge,.47)
  mountain([215,198,154,152,137,169,144,180,186,202,189,157,163,126,142],ridge,.68)
  c.fillStyle=vertical(143,shore,mist+'00',mist+'96')
  c.fillRect(0,143,W,shore-143)
  mountain([182,172,168,164,181,174,187,199,209,222,227,225,229,235],pine,.63,10)
  mountain([228,227,230,227,226,229,228,227,224,210,195,186,151,126],pine,.86,21)

  // Mirror the mountains softly below the waterline. Keep fine texture and
  // silhouettes on the right so long book titles have a quiet background.
  c.save()
  c.translate(0,shore)
  c.scale(1,-(bottom-shore)/shore)
  c.globalAlpha=.52
  c.drawImage(canvas,0,0,size.width,size.height*shore/bottom,0,-shore,W,shore)
  c.restore()
  c.fillStyle=vertical(shore,bottom,lake+'60',lake+'af',ridge+'91')
  c.fillRect(0,shore,W,bottom-shore)
  for(let i=0;i<125;i++){
    const y=random()*102,x=random()*W
    c.fillStyle=(i%5?mist:ridge)+(i%3?'5c':'a8')
    c.fillRect(x,shore+2+y,random()*38+4,random()*.85+.5)
    if(i%2===0){
      c.fillStyle=sun+'bc'
      c.fillRect(sunX+(random()-.5)*(24+y*.64),shore+y,random()*14+3,1.35)
    }
  }
  // A small sail and its reflection give a sense of distance.
  c.save()
  c.translate(mobile?742:653,mobile?251:264)
  c.scale(1/aspect,1)
  c.fillStyle=pine
  c.fill(new Path2D('M-16 -3 L17 -3 L10 1 H-11 Z'))
  c.fillRect(1,-39,1,37)
  c.fillStyle='#fffdf3'
  c.fill(new Path2D('M0 -37 L0 -6 H-15 Q-4 -21 0 -37 M4 -27 Q10 -17 15 -6 H4 Z'))
  c.fillStyle=mist+'c7'
  c.fillRect(-19,3,38,1.5)
  c.fillRect(-12,7,20,1.5)
  c.fillRect(-4,11,11,1.2)
  c.restore()
  for(const [x,y,k] of [[575,71,.85],[606,61,.58],[591,92,.46],[753,119,.38]]){
    c.save()
    c.translate(x+(mobile?50:0),y)
    c.scale(k/aspect,k)
    c.fillStyle=pine+'cc'
    c.fill(new Path2D('M-12 -5 Q-5 -5 0 -1 Q4 -7 12 -8 Q5 -5 0 3 Q-5 -2 -12 -5'))
    c.restore()
  }
  c.fillStyle=ramp(c.createLinearGradient(0,0,mobile?850:733,0),sky,sky+'fa',sky+'ec',sky+'b5',sky+'2e',sky+'00')
  c.fillRect(0,0,W,bottom)
  return true
}
