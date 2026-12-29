import test from 'node:test'
import assert from 'node:assert/strict'
import { artSize, bendLens, lensCrop } from '../src/optics.ts'
import { cardThemes, readCardTheme, readSurface, saveCardTheme } from '../src/cardThemes.ts'
import { remember } from '../src/preferences.ts'
import { drawWallpaper } from '../src/wallpaper.ts'
import { sidebarCenter, snapIndex, snapSwitch } from '../src/glassSelection.ts'
import { createTabBarMotion, TAB_BAR } from '../src/vendor/liquid-glass/glass-tab-bar-motion.ts'

const mobileBar = {
  w: 356, h: 68,
  slots: Array.from({length:5},(_,i)=>({x:42+i*68,w:76})),
}

test('glass options snap across unequal widths and wrapped rows without jitter at gaps',()=>{
  const boxes=[
    {left:0,right:50,top:0,bottom:40},
    {left:56,right:200,top:0,bottom:40},
    {left:0,right:80,top:48,bottom:85},
  ]
  assert.equal(snapIndex(boxes,54,20,0),0)
  assert.equal(snapIndex(boxes,58,20,0),1)
  assert.equal(snapIndex(boxes,55,51,1),2)
  assert.equal(snapIndex(boxes,170,20,2),1)
})

test('the sidebar follows the displacement of the glass even when the pointer is in a different row',()=>{
  const centers=[24,81,138,195,252]
  const boxes=centers.map(c=>({left:0,right:180,top:c-24,bottom:c+24}))
  const grab=centers[0]+18
  const pointerY=centers[2]-18
  const glassY=sidebarCenter(centers,0,pointerY-grab)
  assert.equal(snapIndex(boxes,90,pointerY),2)
  assert.equal(snapIndex(boxes,90,glassY),1)
  assert.equal(sidebarCenter(centers,2,-300),centers[0])
  assert.equal(sidebarCenter(centers,2,300),centers[4])
})

test('the sidebar eases towards each centre without jumps or dead zones between uneven rows',()=>{
  const centers=[20,77,142,193]
  const y=(v:number)=>sidebarCenter(centers,2,v-centers[2])
  for (const c of centers)assert.equal(y(c),c)
  for(let i=1;i<centers.length;i++){
    const a=centers[i-1], b=centers[i]
    assert.ok(y(a+10)<a+10 && y(b-10)>b-10)
    for(let row=a+1;row<=b;row++){
      assert.ok(y(row)>y(row-1))
      assert.ok(Math.abs(y(row)-row)<5)
    }
  }
})

test('a switch can snap in either direction and return before release',()=>{
  assert.equal(snapSwitch(false,9,22,null),0)
  assert.equal(snapSwitch(false,14,22,0),1)
  assert.equal(snapSwitch(false,11,22,1),1)
  assert.equal(snapSwitch(false,0,22,1),0)
  assert.equal(snapSwitch(true,-15,22,null),0)
})

test('the held lens snaps to the tab centre but selects only on release',()=>{
  const motion=createTabBarMotion(mobileBar,0)
  motion.press({x:45,y:35})
  motion.move({x:155,y:34})
  for(let i=0;i<120;i++)motion.step(1/60)
  assert.ok(Math.abs(motion.step(1/60).lens.x-mobileBar.slots[2].x)<.1)
  assert.equal(motion.over,2)
  assert.equal(motion.selected,0)
  assert.equal(motion.release(true),2)
})

test('the mobile lens lifts, previews a tab and returns to the current link when cancelled',()=>{
  const motion=createTabBarMotion(mobileBar,0)
  const rest=motion.step(1/60)
  assert.equal(motion.press({x:42,y:34}),true)
  for(let i=0;i<30;i++)motion.step(1/60)
  const held=motion.step(1/60)
  assert.ok(held.up>.95 && held.lens.grow>0 && held.bar.sx>1)
  motion.move({x:mobileBar.w+50,y:34})
  const moving=motion.step(1/60)
  assert.ok(moving.bar.x>0 && moving.bar.x<TAB_BAR.pull)
  assert.equal(motion.over,4)
  assert.equal(motion.selected,0)
  assert.equal(motion.release(false),0)
  for(let i=0;i<180;i++)motion.step(1/60)
  assert.deepEqual(motion.step(1/60),rest)
})

test('the lens settles on the released tab, then follows a resized bar or keyboard selection',()=>{
  const motion=createTabBarMotion(mobileBar,0)
  motion.press({x:42,y:34})
  motion.move({x:178,y:34})
  assert.equal(motion.release(true),2)
  for(let i=0;i<180;i++)motion.step(1/60)
  assert.equal(motion.step(1/60).lens.x,178)
  const slots=mobileBar.slots.map((_,i)=>({x:36+i*56,w:64}))
  motion.layout({w:296,h:68,slots})
  motion.select(4)
  for(let i=0;i<180;i++)motion.step(1/60)
  const landed=motion.step(1/60)
  assert.equal(landed.moving,false)
  assert.equal(landed.lens.x,slots[4].x)
  assert.equal(landed.lens.w,slots[4].w)
  assert.equal(landed.up,0)
})

test('the plan and card landscapes accept minified colours and stop when the original palette returns',t=>{
  let glass=true
  let stops=0
  const mirrors:number[][]=[]
  const gradient={
    addColorStop(position:number,color:string){
      assert.ok(position>=0 && position<=1)
      assert.match(color,/^#[0-9a-f]{6}([0-9a-f]{2})?$/i)
      stops++
    },
  }
  const context={
    createRadialGradient:()=>gradient,createLinearGradient:()=>gradient,
    drawImage(_canvas:unknown,...bounds:number[]){mirrors.push(bounds)},
    fillRect(){},scale(){},save(){},restore(){},translate(){},
    beginPath(){},moveTo(){},lineTo(){},arc(){},fill(){},
  }
  const canvas={clientWidth:1366,clientHeight:900,getContext:()=>context} as unknown as HTMLCanvasElement
  for(const [key,value] of Object.entries({
    document:{documentElement:{dataset:{scheme:'light'}}},
    getComputedStyle:()=>({getPropertyValue:(name:string)=>glass ? name==='--mist'?'#fff':' #1fa2df ' : ''}),
    devicePixelRatio:3,Path2D:class {},
  })){
    const before=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{value,configurable:true})
    t.after(()=>before?Object.defineProperty(globalThis,key,before):Reflect.deleteProperty(globalThis,key))
  }
  assert.equal(drawWallpaper(canvas),true)
  assert.ok(stops>0)
  assert.ok(canvas.width*canvas.height<=960000)
  for(const [w,h] of [[1440,900],[390,844],[321,240]]){
    const deck={clientWidth:w,clientHeight:h,getContext:()=>context} as unknown as HTMLCanvasElement
    assert.equal(drawWallpaper(deck,'deck'),true)
    assert.ok(deck.width*deck.height<=960000)
    const [x,y,sw,sh,left,,span]=mirrors.at(-1)!
    assert.deepEqual([x,y,sw],[0,0,deck.width])
    assert.ok(sh>deck.height*.5&&sh<deck.height*.53)
    assert.equal(left+span/2,560,'the water reflection is centred after cropping')
  }
  glass=false
  assert.equal(drawWallpaper(canvas),false)
  assert.equal(drawWallpaper(canvas,'deck'),false)
})

test('no drawing context or no visible area leaves the CSS fallback in place',()=>{
  const unavailable={clientWidth:390,clientHeight:844,getContext:()=>null}
  const hidden={clientWidth:0,clientHeight:0,getContext:()=>({})}
  for(const item of [unavailable,hidden])assert.equal(drawWallpaper(item as unknown as HTMLCanvasElement),false)
})

test('lens sampling is independent of scroll position and cropped to the ring at the image resolution',()=>{
  const sky={width:1800,height:450}
  const crop=(top:number)=>lensCrop(sky,{left:150,top,width:1200,height:300},{left:950,top:top+60,width:180,height:180})
  assert.deepEqual(crop(345),[1200,90,270,270])
  assert.deepEqual(crop(-50),crop(345))
})

test('a card samples the same lake while dragging beyond the viewport and returning',()=>{
  const lake={width:585,height:1266}
  const table={left:10,top:20,width:390,height:844}
  const sample=(dx:number)=>lensCrop(lake,table,{left:45+dx,top:210,width:320,height:426})
  assert.deepEqual(sample(-48),[-19.5,285,480,639])
  assert.deepEqual(sample(48),[124.5,285,480,639])
  assert.deepEqual(sample(0),[52.5,285,480,639])
})

test('static refraction bends the edges of a cover and a ring inwards, keeping a clear centre',()=>{
  for (const [width,height,radius] of [[90,110,14],[85,85,42.5]]) {
    const source=new Uint8ClampedArray(width*height*4)
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      source.set([x,y,120,255],(y*width+x)*4)
    }
    const pixels=bendLens(source,width,height,radius,10,18,1.1)
    const pixel=(x:number,y:number)=>Array.from(pixels.slice((y*width+x)*4,(y*width+x)*4+4))
    const x=Math.floor(width/2),y=Math.floor(height/2)
    assert.deepEqual(pixel(x,y),[x,y,120,255])
    assert.ok(pixel(0,y)[0]>pixel(5,y)[0])
    assert.equal(pixel(0,y)[0]+pixel(width-1,y)[0],width-1)
    assert.equal(pixel(x,0)[1]+pixel(x,height-1)[1],height-1)
    assert.ok(pixels.every((value,i)=>i%4!==3||value===255))
    assert.equal(source[y*width*4],0)
  }
})

test('the plan caps backing pixels on high DPI devices while keeping its aspect ratio',()=>{
  assert.deepEqual(artSize(360,190,3),{width:720,height:380})
  for(const [w,h] of [[1920,280],[600,1050],[1200,760]]){
    const {width,height}=artSize(w,h,3)
    assert.ok(width<=1800 && width*height<=960000)
    assert.ok(Math.abs(width/height-w/h)<.02)
  }
})

test('each surface keeps its own card style and an unknown preference falls back safely',t=>{
  const values=new Map<string,string>()
  for (const [key,value] of Object.entries({
    location:{protocol:'https:',pathname:'/re-words/'},
    localStorage:{getItem:(k:string)=>values.get(k),setItem:(k:string,v:string)=>values.set(k,v)},
  })) {
    const before=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{value,configurable:true})
    t.after(()=>before?Object.defineProperty(globalThis,key,before):Reflect.deleteProperty(globalThis,key))
  }
  assert.equal(readSurface(),'glass')
  assert.equal(readCardTheme(),'glass')
  assert.equal(new Set(cardThemes.map(t=>t.id)).size,cardThemes.length)
  for (const {id} of cardThemes) {
    saveCardTheme(id)
    assert.equal(readCardTheme(),id)
  }
  saveCardTheme('coast')
  remember('surface','original')
  assert.equal(readCardTheme(),'classic')
  saveCardTheme('ink')
  remember('surface','glass')
  assert.equal(readCardTheme(),'coast')
  remember('surface','original')
  assert.equal(readCardTheme(),'ink')
  remember('card-theme','unexpected')
  assert.equal(readCardTheme(),'classic')
  remember('surface','unexpected')
  assert.equal(readSurface(),'glass')
  assert.equal(readCardTheme(),'coast')
})

test('unavailable local storage keeps a usable default surface without breaking study',()=>{
  assert.equal(readSurface(),'glass')
  saveCardTheme('sakura')
  assert.equal(readCardTheme(),'glass')
})
