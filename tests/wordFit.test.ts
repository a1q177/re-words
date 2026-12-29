import test from 'node:test'
import assert from 'node:assert/strict'
import { fitWordWidth } from '../src/wordFit.ts'

const card = {width:480, limit:240, font:48, min:21, phrase:false}

test('a word that already fits keeps its native font and a proportional fit takes a single pass',()=>{
  fitWordWidth({...card,width:210},()=>assert.fail('unnecessary resize'))
  const sizes:number[]=[]
  fitWordWidth(card,(size,wrap)=>{
    assert.equal(wrap,false)
    sizes.push(size)
    return size*10
  })
  assert.deepEqual(sizes,[23.9])
})

test('rechecks actual layout when a mobile browser renders a wider face at smaller sizes',()=>{
  const widths:number[]=[]
  fitWordWidth(card,(size,wrap)=>{
    assert.equal(wrap,false)
    const rendered=Math.ceil(size*11)
    widths.push(rendered)
    return rendered
  })
  assert.ok(widths[0]>card.limit)
  assert.ok(widths.at(-1)!<=card.limit)
  assert.ok(widths.length<=3)
})

test('phrases can wrap and an unshrinkable word keeps the readable scrolling fallback',()=>{
  fitWordWidth({...card,width:720,phrase:true},(size,wrap)=>{
    assert.equal(wrap,true)
    assert.ok(size>=card.min)
    return 208
  })
  const sizes:number[]=[]
  fitWordWidth(card,size=>{
    sizes.push(size)
    return 400
  })
  assert.equal(sizes.at(-1),13)
  assert.ok(sizes.length<=3)
})
