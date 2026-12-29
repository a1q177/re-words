import { useEffect, useRef, useState } from 'react'
import { Check, CloudDownload, RotateCw } from 'lucide-react'
import { GlassButton } from './GlassControls.tsx'

type Status = { core:boolean; books:{title:string; ready:boolean}[]; bytes:number; missing:number }
const available = import.meta.env.PROD && location.protocol !== 'file:' && 'serviceWorker' in navigator && window.isSecureContext

async function askWorker(retry:boolean):Promise<Status> {
  if (retry) await navigator.serviceWorker.register(new URL('./sw.js', document.baseURI))
  const worker = (await navigator.serviceWorker.ready).active
  if (!worker) throw new Error()
  return new Promise<Status>((resolve,reject)=>{
    const {port1,port2} = new MessageChannel()
    const timer=window.setTimeout(()=>{port1.close();reject()},18000)
    port1.onmessage=event=>{
      window.clearTimeout(timer)
      port1.close()
      if (event.data) resolve(event.data)
      else reject()
    }
    worker.postMessage(retry?'offline-retry':'offline-check',[port2])
  })
}

export function OfflinePanel() {
  const [status,setStatus] = useState<Status>()
  const [busy,setBusy] = useState(available)
  const [waiting,setWaiting] = useState(false)
  const sequence = useRef(0)
  useEffect(()=>{
    if (!available) return
    const refresh = ()=>void check(false)
    const controller = new AbortController()
    const {signal} = controller
    void navigator.serviceWorker.ready.then(registration=>{
      if (signal.aborted) return
      const watch = ()=>{
        const worker = registration.installing
        worker?.addEventListener('statechange',()=>{
          if (worker.state==='installed') setWaiting(!!registration.waiting)
        },{signal})
      }
      watch()
      registration.addEventListener('updatefound',watch,{signal})
    }).catch(()=>{})
    refresh()
    navigator.serviceWorker.addEventListener('controllerchange',refresh,{signal})
    window.addEventListener('online',refresh,{signal})
    return ()=>{
      sequence.current++
      controller.abort()
    }
  },[])
  async function check(retry:boolean) {
    const id=++sequence.current
    setBusy(true)
    const timer=window.setTimeout(()=>{
      if (id!==sequence.current) return
      sequence.current++
      setStatus(undefined)
      setBusy(false)
    },20000)
    try {
      const registration=await navigator.serviceWorker.getRegistration()
      if(id===sequence.current)setWaiting(!!registration?.waiting)
      const result=await askWorker(retry)
      if (id===sequence.current) {
        setWaiting(!!registration?.waiting)
        setStatus(result)
      }
    } catch { if (id===sequence.current) setStatus(undefined) }
    finally {
      window.clearTimeout(timer)
      if (id===sequence.current) setBusy(false)
    }
  }
  const ready = status?.core && !status.missing && status.books.every(book=>book.ready)
  const message = !available ? location.protocol==='file:'?'当前使用本地文件，离线资源以文件内置内容为准。':
    '离线缓存需要在支持此功能的 HTTPS 网站或本机预览中使用。' :
    busy ? '正在检查离线资源…' : waiting ? '有新版本等待启用，请关闭本站的所有标签页后重新打开。' :
    !status ? '尚未确认离线状态，请联网后重试。' :
    ready ? '页面和 '+status.books.length+' 本内置词书均可离线使用' :
    status.core ? '页面可离线使用，还有 '+status.missing+' 项资源待下载。' : '离线页面不完整，请联网补齐。'
  return <section className="panel offline-panel" id="offline">
    <div className="section-head"><h2><CloudDownload size={20}/>离线资源</h2>
      {available && <GlassButton className="button compact secondary" disabled={busy} onClick={()=>void check(true)}>
        <RotateCw size={15}/>{busy?'检查中':ready?'重新检查':'重试下载'}</GlassButton>}
    </div>
    <p role="status">{message}</p>
    {status && <><div className="resource-list">{status.books.map(book=><span key={book.title} data-ready={book.ready}>
      {book.ready && <Check size={15} aria-label="已缓存"/>}{book.title}{!book.ready && ' · 待下载'}</span>)}</div>
      <p className="hint">已缓存页面和资源约 {(status.bytes/1e6).toFixed(2)} MB（按文件大小估算）。不含个人数据与语音。离线朗读依赖设备上的英语语音或已缓存发音。</p></>}
  </section>
}
