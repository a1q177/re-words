import { GlassButton, GlassFileButton } from './GlassControls.tsx'
import { useEffect, useMemo, useRef, useState } from 'react'
import qr from 'qrcode-generator'
import type JsQR from 'jsqr'
import { Camera, Copy, ImagePlus } from 'lucide-react'

function decode(jsQR: typeof JsQR, source: HTMLVideoElement | HTMLImageElement, canvas: HTMLCanvasElement, zoom = 1) {
  const video = source instanceof HTMLVideoElement
  const width = video ? source.videoWidth : source.naturalWidth
  const height = video ? source.videoHeight : source.naturalHeight
  if (!width || !height) return
  const scale = Math.min(zoom, (video ? 1050 : 2000) / Math.max(width, height))
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.drawImage(source, 0, 0, canvas.width, canvas.height)
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
  return jsQR(pixels.data, pixels.width, pixels.height, { inversionAttempts: 'dontInvert' })?.data
}

export function Code({ code, label }: { code: string; label: string }) {
  const [copy, setCopy] = useState('')
  const [expand, setExpand] = useState(false)
  const image = useMemo(() => {
    const qrCode = qr(0, 'M')
    qrCode.addData(code, 'Byte')
    qrCode.make()
    return { url: qrCode.createDataURL(6, 24), grid: qrCode.getModuleCount() + 8 }
  }, [code])
  return <>
    <button className={'qr-paper' + (expand ? ' expanded' : '')} aria-label={expand ? '缩小二维码' : '放大二维码'}
      onClick={() => setExpand(!expand)}><img src={image.url} alt={label}
        style={expand ? undefined : { width: `max(min(100%, ${image.grid * 3}px), round(down, min(380px, 100%), ${image.grid}px))` }}/></button>
    <details className="code-details"><summary>查看或复制连接码</summary>
      <textarea readOnly rows={2} aria-label={label + '文本'} value={code} onFocus={event => event.target.select()}/>
      <GlassButton type="button" className="button compact secondary" onClick={async () => {
        try { await navigator.clipboard.writeText(code); setCopy('已复制') }
        catch { setCopy('请选中上方文字复制') }
      }}><Copy size={15}/>{copy || '复制连接码'}</GlassButton>
    </details>
  </>
}

export function Scanner({ submit, reply, camera }: { submit: (value: string) => void; reply: boolean; camera: boolean }) {
  const cameraAvailable = typeof navigator.mediaDevices?.getUserMedia === 'function'
  const [scan, setScan] = useState(camera && cameraAvailable)
  const [front, setFront] = useState(false)
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const target = useRef<HTMLVideoElement>(null)
  const latest = useRef(submit)
  latest.current = submit
  useEffect(() => {
    const video = target.current
    if (!scan || !video) return
    let stream: MediaStream | undefined
    let stopped = false
    let timer = 0
    const canvas = document.createElement('canvas')
    const release = () => {
      stopped = true
      clearTimeout(timer)
      stream?.getTracks().forEach(track => track.stop())
      video.srcObject = null
    }
    const fail = (reason: unknown) => {
      if (stopped) return
      setError(reason instanceof Error && reason.name === 'NotAllowedError'
        ? '相机权限未开启。请在浏览器和系统设置中允许访问相机，或使用图片或连接码。'
        : '无法使用摄像头。请关闭占用相机的应用，或使用图片或连接码。')
      setScan(false)
      release()
    }
    let attempt = 0
    const tick = (jsQR: typeof JsQR) => {
      if (stopped) return
      try {
        const code = decode(jsQR, video, canvas, [1, .85, 1.25][attempt++ % 3])
        if (code) { release(); latest.current(code); return }
        timer = window.setTimeout(() => tick(jsQR), 150)
      } catch (e) { fail(e) }
    }
    async function start(video: HTMLVideoElement) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: {
          facingMode: { ideal: front ? 'user' : 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 },
        }, audio: false })
        if (stopped) { stream.getTracks().forEach(track => track.stop()); return }
        video.srcObject = stream
        await video.play()
        tick((await import('jsqr')).default)
      } catch (e) { fail(e) }
    }
    void start(video)
    return release
  }, [scan, front])

  async function upload(file: File) {
    setError('')
    setScan(false)
    const url = URL.createObjectURL(file)
    try {
      if (file.size > 16_000_000 || !/^image\/(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(file.type)) throw new Error()
      const image = new Image()
      image.src = url
      await image.decode()
      const jsQR = (await import('jsqr')).default
      const canvas = document.createElement('canvas')
      let code
      for (const zoom of [1, 1.75, 2.5, 3, 1.3, .85]) {
        code = decode(jsQR, image, canvas, zoom)
        if (code) break
      }
      if (!code) throw new Error()
      submit(code)
    } catch { setError('未识别到二维码。请裁到只剩完整的二维码和白边，或直接粘贴连接码。') }
    finally { URL.revokeObjectURL(url) }
  }

  return <div className="reader-qr">
    {scan && <>
      <div className="camera-view"><video ref={target} playsInline muted autoPlay/><div/></div>
      <p>让二维码完整出现在画面中，保持清晰。</p>
      <div className="actions"><GlassButton className="button secondary compact" onClick={() => setFront(!front)}>切换镜头</GlassButton>
        <GlassButton className="button secondary compact" onClick={() => setScan(false)}>关闭相机</GlassButton></div>
    </>}
    {error && <p className="inline-error" role="alert">{error}</p>}
    {!cameraAvailable && <p>当前浏览器无法直接打开相机，可选择二维码图片或粘贴连接码。</p>}
    <div className="actions">
      {!scan && cameraAvailable && <GlassButton className="button primary" onClick={() => { setError(''); setScan(true) }}><Camera size={17}/>开启相机</GlassButton>}
      <GlassFileButton className="button secondary file-button" input={
        <input type="file" accept="image/*" aria-label="识别二维码图片" onChange={event => {
          const file = event.target.files?.[0]
          if (file) void upload(file)
          event.target.value = ''
        }}/>
      }><ImagePlus size={18}/>识别图片</GlassFileButton>
    </div>
    <details className="code-details" onToggle={event => { if (event.currentTarget.open) setScan(false) }}>
      <summary>粘贴{reply ? '回传码' : '配对码'}文本</summary>
      <textarea rows={3} maxLength={2300} autoComplete="off" spellCheck={false} value={text} aria-label="粘贴连接码" placeholder="粘贴另一台设备复制的连接码"
        onChange={event => setText(event.target.value)}/>
      <GlassButton className="button primary compact" disabled={!text.trim()} onClick={() => submit(text)}>使用连接码</GlassButton>
    </details>
  </div>
}
