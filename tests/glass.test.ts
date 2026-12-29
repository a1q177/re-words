import test from 'node:test'
import assert from 'node:assert/strict'
import { bevelMap } from '../src/optics.ts'
import { cardThemes, readCardTheme, readSurface, saveCardTheme } from '../src/cardThemes.ts'
import { remember } from '../src/preferences.ts'
import { drawWallpaper } from '../src/wallpaper.ts'

test('the shared background accepts minified colours and stops when the original palette returns',t=>{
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
    createRadialGradient:()=>gradient,fillRect(){},scale(){},save(){},restore(){},translate(){},rotate(){},
  }
  const canvas={clientWidth:1366,clientHeight:900,getContext:()=>context} as unknown as HTMLCanvasElement
  for(const [key,value] of Object.entries({
    document:{documentElement:{dataset:{scheme:'light'}}},
    getComputedStyle:()=>({getPropertyValue:(name:string)=>glass ? name==='--ice'?'#fff':' #1fa2df ' : ''}),
    devicePixelRatio:3,
  })){
    const before=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{value,configurable:true})
    t.after(()=>before?Object.defineProperty(globalThis,key,before):Reflect.deleteProperty(globalThis,key))
  }
  assert.equal(drawWallpaper(canvas),true)
  assert.ok(stops>0)
  assert.equal(canvas.width,2400)
  glass=false
  assert.equal(drawWallpaper(canvas),false)
})

test('no drawing context or no visible area leaves the CSS fallback in place',()=>{
  const unavailable={clientWidth:390,clientHeight:844,getContext:()=>null}
  const hidden={clientWidth:0,clientHeight:0,getContext:()=>({})}
  for(const item of [unavailable,hidden])assert.equal(drawWallpaper(item as unknown as HTMLCanvasElement),false)
})

test('lens maps leave the center flat and refract symmetrically along curved edges',()=>{
  const width=160,height=52
  const pixels=bevelMap(width,height,26,11)
  function pixel(x:number,y:number) {
    const offset=(y*width+x)*4
    return [...pixels.subarray(offset,offset+4)]
  }
  assert.deepEqual(pixel(80,26),[128,128,128,255])
  assert.deepEqual(pixel(0,0),pixel(80,26))
  assert.ok(pixel(0,26)[0]>pixel(6,26)[0])
  assert.ok(pixel(6,26)[0]>128)
  assert.equal(pixel(0,26)[0]+pixel(159,26)[0],256)
  assert.equal(pixel(80,0)[1]+pixel(80,51)[1],256)
  assert.ok(pixel(9,9)[0]>128 && pixel(9,9)[1]>128)
  // The centerline of this even-height capsule falls between rows 25 and 26.
  assert.equal(pixel(0,26)[1]+pixel(0,25)[1],256)
  assert.equal(pixel(80,0)[0],128)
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
