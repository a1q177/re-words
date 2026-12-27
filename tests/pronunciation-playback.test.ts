import assert from 'node:assert/strict'
import test from 'node:test'
import { localEnglish } from '../src/pronunciation.ts'
import { playPronunciation, prefetchPronunciations } from '../src/audioCache.ts'

const english = { lang:'en-GB', localService:true }
const cloud = { lang:'en-US', localService:false }
test('device fallback never picks cloud or non-English voices', () => {
  assert.equal(localEnglish([cloud, {lang:'zh-CN',localService:true}] as SpeechSynthesisVoice[]), undefined)
  assert.equal(localEnglish([{lang:'en',localService:true},english] as SpeechSynthesisVoice[]), english)
  assert.equal(localEnglish([{lang:'en_US',localService:true}] as SpeechSynthesisVoice[])?.lang, 'en_US')
})

test('word and sentence playback share cancellation, fallback and local-only preferences', async t => {
  const g = globalThis as any
  function mock(key:string,value:unknown) {
    const descriptor = Object.getOwnPropertyDescriptor(g,key)
    Object.defineProperty(g,key,{configurable:true,value})
    t.after(()=>{ if(descriptor)Object.defineProperty(g,key,descriptor);else delete g[key] })
  }
  let mode = 'local', connected = true, fail = true
  let voices = [cloud]
  const messages: string[] = []
  const audio: string[] = []
  const speech = Object.assign(new EventTarget(), {
    getVoices:()=>voices, cancel(){},
    speak(u:any){messages.push('device '+u.text);u.onstart();queueMicrotask(()=>u.onend?.())},
  })
  mock('SpeechSynthesisUtterance', class { text:string; constructor(text:string){this.text=text} })
  mock('navigator',{get onLine(){return connected}})
  mock('window',{speechSynthesis:speech,isSecureContext:true})
  mock('location',{protocol:'https:',pathname:'/'})
  mock('localStorage',{getItem:()=>mode})
  mock('Audio',class {
    src=''
    setAttribute(){} load(){} pause(){} removeAttribute(){}
    async play(){
      audio.push(this.src)
      if(fail)throw new DOMException('bad clip','NotSupportedError')
      ;(this as any).onplaying()
      queueMicrotask(()=>(this as any).onended?.())
    }
  })
  const say=(text:string)=>{
    const control=new AbortController()
    playPronunciation(text,{
      signal:control.signal,
      start:()=>messages.push('start'),
      end:error=>messages.push(error?'error':'end'),
    })
    return control
  }
  const tick=()=>new Promise(resolve=>setTimeout(resolve,5))
  prefetchPronunciations(['adapt'])
  say('old card').abort()
  say('local only')
  voices=[cloud, english]
  speech.dispatchEvent(new Event('voiceschanged'))
  await tick()
  assert.deepEqual(messages.splice(0),['device local only','start','end'])
  assert.equal(audio.length,0)
  mode='online'
  connected=false
  say('offline')
  await tick()
  assert.deepEqual(messages.splice(0),['device offline','start','end'])
  assert.equal(audio.length,0)
  connected=true
  say('adapt')
  await tick()
  assert.equal(audio.splice(0).length,2)
  assert.deepEqual(messages.splice(0),['device adapt','start','end'])
  say('A test sentence.')
  await tick()
  assert.equal(audio.splice(0).length,1)
  assert.deepEqual(messages.splice(0),['device A test sentence.','start','end'])
  fail=false
  say('The next example.')
  await tick()
  assert.equal(audio.splice(0).length,1)
  assert.deepEqual(messages.splice(0),['start','end'])
  let resolve!: (value:unknown)=>void
  let network = 0
  mock('caches',{open:async()=>({match:()=>new Promise(done=>{resolve=done})})})
  mock('fetch',async()=>{network++;throw new Error()})
  const future=say('cached example')
  await tick()
  future.abort()
  mode='local'
  resolve(undefined)
  await tick()
  assert.equal(network,0)
  assert.equal(messages.length,0)
  assert.equal(audio.length,0)
  voices=[]
  say('late voices').abort()
  voices=[english]
  speech.dispatchEvent(new Event('voiceschanged'))
  assert.equal(messages.length,0)
})
