import test from 'node:test'
import assert from 'node:assert/strict'
import { bevelMap } from '../src/optics.ts'
import { cardThemes, readCardTheme, readSurface, saveCardTheme } from '../src/cardThemes.ts'
import { remember } from '../src/preferences.ts'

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
