import test from 'node:test'
import assert from 'node:assert/strict'
import { artSize, lensCrop } from '../src/optics.ts'
import { cardThemes, readCardTheme, readSurface, saveCardTheme } from '../src/cardThemes.ts'
import { remember } from '../src/preferences.ts'
import { drawWallpaper } from '../src/wallpaper.ts'

test('the plan landscape accepts minified colours and stops when the original palette returns',t=>{
  let glass=true
  let stops=0
  const gradient={
    addColorStop(position:number,color:string){
      assert.ok(position>=0 && position<=1)
      assert.match(color,/^#[0-9a-f]{6}([0-9a-f]{2})?$/i)
      stops++
    },
  }
  const context={
    createRadialGradient:()=>gradient,createLinearGradient:()=>gradient,drawImage(){},fillRect(){},scale(){},save(){},restore(){},translate(){},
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
  glass=false
  assert.equal(drawWallpaper(canvas),false)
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
