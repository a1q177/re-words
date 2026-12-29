import test from 'node:test'
import assert from 'node:assert/strict'
import { DRAG_DEAD_ZONE, inwardDrag, pageSwipe, resistedDrag, scrollingVertically, swipeCommit, swipeDistance, swipeOriginAllowed } from '../src/gesture.ts'
import { ratingForDirection, swipeLabel } from '../src/cardDeck.ts'
import { defaults, readDeckOptions, saveDeckOptions } from '../src/deckOptions.ts'

test('sensitivity changes the distance required for a rating, never the vertical guard', () => {
  assert.equal(swipeCommit(62,2,360,500,'quick'),true)
  assert.equal(swipeCommit(62,2,360,500,'normal'),false)
  assert.equal(swipeCommit(90,2,360,500,'normal'),true)
  assert.equal(swipeCommit(90,2,360,500,'careful'),false)
  assert.equal(swipeCommit(-110,2,360,500,'careful'),true)
  assert.equal(swipeCommit(90,90,360,100,'quick'),false)
})

test('reverse swaps only the two swipe directions, including the revealed card and its hint', () => {
  assert.equal(ratingForDirection(true,false,true),'known')
  assert.equal(ratingForDirection(true,true,true),'hard')
  assert.equal(ratingForDirection(false,true,true),'again')
  assert.equal(swipeLabel(true,false,true),'确定记得')
  assert.equal(swipeLabel(true,true,true),'待强化')
  assert.equal(swipeLabel(false,true,true),'记错了')
  assert.equal(swipeLabel(false,false,true),'不记得')
})

test('only the tablet arrows constrain the drag to their inward direction',()=>{
  for(const edge of ['left','right'] as const){
    const sign=edge==='left'?1:-1
    const forward=inwardDrag(sign*115,edge)
    assert.equal(forward,sign*115)
    assert.equal(swipeCommit(forward,0,448,600),true)
    assert.equal(ratingForDirection(forward<0,false),edge==='left'?'known':'again')
    assert.equal(ratingForDirection(forward<0,true,true),edge==='left'?'again':'hard')
    assert.equal(swipeCommit(inwardDrag(0,edge),0,448,600),false)
    assert.equal(inwardDrag(-sign*115,edge),0)
  }
})

test('empty space on either side of a study card accepts both swipe directions',()=>{
  for(const origin of [160,1024-160]){
    for(const dx of [-115,115]){
      assert.ok(swipeOriginAllowed(origin,1024))
      const travel=inwardDrag(dx)
      assert.equal(travel,dx)
      assert.ok(swipeCommit(travel,0,448,600))
      assert.equal(ratingForDirection(travel<0,false),dx<0?'again':'known')
      assert.equal(ratingForDirection(travel<0,true,true),dx<0?'hard':'again')
    }
  }
})

test('tablet edges use the card threshold while paper keeps its stricter direction guard',()=>{
  for(const width of [370,440,448]){
    for(const mode of ['normal','quick','careful'] as const){
      const distance=swipeDistance(width,mode)
      assert.equal(swipeCommit(distance-1,0,width,800,mode),false)
      assert.equal(swipeCommit(-distance,0,width,800,mode),true)
    }
  }
  assert.equal(pageSwipe(-59,0),false)
  assert.equal(pageSwipe(60,-32),true)
  assert.equal(pageSwipe(60,35),false)
  assert.equal(pageSwipe(inwardDrag(-80,'right'),20),true)
  assert.equal(pageSwipe(inwardDrag(-80,'left'),20),false)
})

test('unavailable device preference storage leaves every setting usable with its default', () => {
  saveDeckOptions(defaults)
  assert.deepEqual(readDeckOptions(),defaults)
})

test('phone preferences round-trip per site, rejecting unsupported settings individually', (t) => {
  const storage = new Map<string,string>()
  const location = {protocol:'https:',pathname:'/re-words/'}
  for (const [key,value] of Object.entries({
    location,
    localStorage:{getItem:(name:string)=>storage.get(name),setItem:(name:string,text:string)=>storage.set(name,text)},
  })) {
    const before = Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{value,configurable:true})
    t.after(()=>before ? Object.defineProperty(globalThis,key,before) : Reflect.deleteProperty(globalThis,key))
  }
  const saved = {...defaults,hand:'left',grading:'reverse',cardSize:'large',cardFont:'small',controls:'high',reach:'single',sensitivity:'quick'} as const
  saveDeckOptions(saved)
  assert.deepEqual(readDeckOptions(),saved)
  storage.set('ciye:/re-words/:sensitivity','invalid')
  assert.deepEqual(readDeckOptions(),{...saved,sensitivity:'normal'})
  location.pathname='/other/'
  assert.deepEqual(readDeckOptions(),defaults)
})

test('phone gestures leave either system edge and zoomed pages alone', () => {
  for (const width of [320, 360, 430, 800, 1024, 1366]) {
    assert.equal(swipeOriginAllowed(12, width), false)
    assert.equal(swipeOriginAllowed(width - 16, width), false)
    assert.equal(swipeOriginAllowed(24, width), true)
    assert.equal(swipeOriginAllowed(width - 24, width), true)
    assert.equal(swipeOriginAllowed(width / 2, width, 1.5), false)
  }
  assert.equal(scrollingVertically(0, 6), false)
  assert.equal(scrollingVertically(35, 19), false)
  assert.equal(scrollingVertically(15, -24), true)
  assert.equal(scrollingVertically(-32, 32), true)
})

test('small uncertain dragging barely moves the card and needs a deliberate release', () => {
  assert.equal(resistedDrag(DRAG_DEAD_ZONE, 108), 0)
  assert.ok(resistedDrag(30, 108) > 0 && resistedDrag(30, 108) < 12)
  assert.ok(resistedDrag(80, 108) < 80)
  assert.ok(resistedDrag(80, 108) > resistedDrag(30, 108))
  assert.ok(Math.abs(resistedDrag(400, 108)) < 108)
  assert.equal(resistedDrag(-90, 108), -resistedDrag(90, 108))
  assert.equal(swipeCommit(45, 4, 390, 900), false)
  assert.equal(swipeCommit(60, 8, 390, 500), false)
  assert.equal(swipeCommit(90, 8, 390, 1000), true)
  assert.equal(swipeCommit(70, 67, 390, 120), false)
  assert.equal(swipeCommit(80, 60, 390, 100), true)
  assert.equal(swipeCommit(110, 4, 347, 800), true)
  assert.equal(swipeCommit(90, 2, 390, 90), true)
  assert.equal(swipeCommit(110, 100, 347, 120), false)
  assert.equal(swipeCommit(-110, 3, 347, 800), true)
})
