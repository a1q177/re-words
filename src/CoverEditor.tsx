import { GlassButton, GlassFileButton } from './GlassControls.tsx'
import { useState } from 'react'
import { Check, ImagePlus } from 'lucide-react'
import { Cover } from './College.tsx'
import { coverColors, type Book, type BookCover } from './model.ts'
import { Dialog } from './ui.tsx'

type Draft = Omit<BookCover,'changed'>
const names = ['靛蓝','青碧','琥珀','紫藤','栗棕','玫瑰']

async function readPhoto(file: File) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 15_000_000)
    throw new Error('请选择不超过 15 MB 的 JPG、PNG 或 WebP 图片。')
  const url = URL.createObjectURL(file)
  try {
    const photo = new Image()
    photo.src = url
    await photo.decode()
    return photo
  } finally { URL.revokeObjectURL(url) }
}

// Export a small, opaque thumbnail. The original photo never enters storage or sync.
function drawCrop(canvas: HTMLCanvasElement, photo: HTMLImageElement, position: number) {
  const ctx = canvas.getContext('2d')!
  const scale = Math.max(300/photo.naturalWidth,400/photo.naturalHeight)
  const w = photo.naturalWidth*scale, h = photo.naturalHeight*scale
  ctx.fillStyle = '#fff'
  ctx.fillRect(0,0,300,400)
  ctx.drawImage(photo,(300-w)*position/100,(400-h)*position/100,w,h)
}

function crop(photo: HTMLImageElement, position: number) {
  const canvas = document.createElement('canvas')
  canvas.width = 300
  canvas.height = 400
  drawCrop(canvas,photo,position)
  const url = canvas.toDataURL('image/jpeg',.82)
  if (!url.startsWith('data:image/jpeg;base64,') || url.length > 160000) throw new Error()
  return url
}

export function CoverEditor({ book, save, close }: { book:Book; save:(cover:BookCover)=>void; close:()=>void }) {
  const [draft,setDraft] = useState<Draft>(book.cover ?? {})
  const [photo,setPhoto] = useState<HTMLImageElement>()
  const [position,setPosition] = useState(50)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  async function choose(file: File) {
    setBusy(true)
    setError('')
    try {
      const next = await readPhoto(file)
      setPhoto(next)
      setPosition(50)
      setDraft({})
    } catch (e) { setError(e instanceof Error && e.message.startsWith('请选择') ? e.message : '无法读取图片，请换一张重试。') }
    finally { setBusy(false) }
  }
  function apply(next: Draft) {
    setPhoto(undefined)
    setDraft(next)
    setError('')
  }
  function commit() {
    try {
      const result = photo ? {image:crop(photo,position)} : draft
      save({...result,changed:new Date().toISOString()})
    } catch { setError('处理图片失败，请换一张较小的图片。') }
  }
  return <Dialog title="自定义封面" onClose={close}>
    <div className="dialog-body cover-editor">
      <div className="cover-preview">
        {photo ? <span className="volume"><canvas aria-label="裁剪预览" width="300" height="400"
          ref={canvas=>{ if (canvas) drawCrop(canvas,photo,position) }}/></span>
          : <Cover id={book.id} cover={draft}/>}
        <strong>{book.title}</strong>
      </div>
      <fieldset disabled={busy}>
        <legend>封面配色</legend>
        <div className="cover-colors">{coverColors.map((color,i)=>
          <button key={color} className={'volume '+color} aria-label={names[i]} aria-pressed={color===draft.color}
            onClick={()=>apply({color,label:draft.label})}>{color===draft.color && <Check size={20}/>}</button>)}</div>
        <label className="control"><span>封面文字（最多 4 个字）</span>
          <input value={draft.label ?? ''} placeholder="例如 CET4、精读"
            onChange={e=>apply({color:draft.color ?? 'indigo',label:Array.from(e.target.value).slice(0,4).join('')})}/></label>
        <GlassFileButton className="button secondary file-button" input={
          <input aria-label="选择封面图片" type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{
            if (e.target.files?.[0]) void choose(e.target.files[0])
            e.target.value=''
          }}/>
        }><ImagePlus size={17}/>选择封面图片</GlassFileButton>
        {photo && <label className="control"><span>调整裁剪位置</span><input type="range" min="0" max="100" value={position}
          onChange={e=>setPosition(Number(e.target.value))}/></label>}
      </fieldset>
      <p className="hint">可选配色和文字，或使用图片。图片会在本机裁剪压缩，随词书备份和同步。</p>
      {error && <p className="inline-error" role="alert">{error}</p>}
    </div>
    <div className="dialog-actions">
      <button className="text-link" disabled={busy} onClick={()=>apply({})}>恢复默认</button>
      <GlassButton className="button secondary" onClick={close}>取消</GlassButton>
      <GlassButton className="button primary" disabled={busy} onClick={commit}>{busy?'处理中…':'保存封面'}</GlassButton>
    </div>
  </Dialog>
}
