import { ExampleText } from './WordActions.tsx'
import { Word } from './Word.tsx'
import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react'
import { useGlassSurface } from './GlassEffects.tsx'
import type { ReactNode } from 'react'
import { BookOpen, ChevronDown, Hand as HandIcon, LoaderCircle, Square, Volume2, X } from 'lucide-react'
import type { Entry, Sense } from './model.ts'
import { playPronunciation, prewarmPronunciation } from './audioCache.ts'

export const chapterLabel = (value: string) => value || '未分组'
export const numberLabel = (value: number) => new Intl.NumberFormat('zh-CN').format(value)
export const dateLabel = (value: string | Date) => new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric' }).format(new Date(value))

export function sameDay(first: string, second: Date) {
  return new Date(first).toDateString() === second.toDateString()
}

export function Empty({ icon, title, text, action }: { icon?: ReactNode; title: string; text: string; action?: ReactNode }) {
  return <div className="empty">
    <span className="empty-icon">{icon ?? <BookOpen size={25}/>}</span>
    <h2>{title}</h2><p>{text}</p>{action}
  </div>
}

export type SelectProps = {label:string; value:string; change:(value:string)=>void; children:ReactNode; compact?:boolean; bookPicker?:boolean}

function NativeSelect({label,value,change,children,compact}:SelectProps) {
  const field=<select aria-label={label} value={value} onChange={event=>change(event.target.value)}>{children}</select>
  if(compact)return field
  return <label className="control">
    <span>{label}</span><span className="select-wrap">
      {field}
      <ChevronDown size={16} aria-hidden/>
    </span>
  </label>
}

// Keep the system picker usable in the original theme and during offline updates.
const GlassSelect = lazy(()=>import('./GlassSelect.tsx').catch(()=>({default:NativeSelect})))
export function Select(props:SelectProps) {
  const glass=useGlassSurface()
  const native=<NativeSelect {...props}/>
  if(!glass || !('showPopover' in HTMLElement.prototype))return native
  return <Suspense fallback={native}><GlassSelect {...props}/></Suspense>
}

export function Dialog({ title, onClose, children, wide = false, className = '' }: { className?: string; title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} aria-labelledby={titleId} className={['dialog', wide && 'wide-dialog', className].filter(Boolean).join(' ')} onCancel={(event) => {
    // React also delivers a portalled child dialog's cancellation here.
    if(event.target!==event.currentTarget)return
    event.preventDefault()
    onClose()
  }}>
    <div className="dialog-head"><h2 id={titleId}>{title}</h2><button className="icon-button" aria-label="关闭" onClick={onClose}><X size={21}/></button></div>
    {children}
  </dialog>
}

let bank: Map<string, string> | undefined
let stopPlayback: (() => void) | undefined
export function embeddedSpeech() {
  return !!document.getElementById('local-speech')
}
export function lookupTrack(text: string) {
  if (!bank) {
    const source = document.getElementById('local-speech')
    if (!source) return
    bank = new Map(Object.entries(JSON.parse(source.textContent || '{}') as Record<string, string>))
    source.textContent = ''
  }
  return bank.get(text)
}

export type Handedness = 'left' | 'right'

export function HandToggle({ hand, onChange }: { hand: Handedness; onChange: (hand: Handedness) => void }) {
  const next = hand === 'right' ? 'left' : 'right'
  return <button type="button" className="hand-toggle" onClick={() => onChange(next)}
    aria-label={`惯用手：${hand === 'right' ? '右手' : '左手'}，点按切换为${next === 'right' ? '右手' : '左手'}`}
    title={`切换为${next === 'right' ? '右手' : '左手'}`}>
    <HandIcon size={15} aria-hidden/><span>{hand === 'right' ? '右手' : '左手'}</span>
  </button>
}

export function Listen({ text, label, className, notify, preload = false }: { text: string; label: string; className?: string; notify?: (message: string) => void; preload?: boolean }) {
  const [error, setError] = useState('')
  const [status, setStatus] = useState<'idle'|'loading'|'playing'>('idle')
  const current = useRef<(() => void) | null>(null)
  useEffect(() => {
    setError('')
    const hide = () => current.current?.()
    window.addEventListener('pagehide', hide)
    return () => {
      window.removeEventListener('pagehide', hide)
      hide()
    }
  }, [text])
  useEffect(() => {
    if (!error) return
    const timer = window.setTimeout(() => setError(''), 4500)
    return () => window.clearTimeout(timer)
  }, [error])
  useEffect(() => {
    if (preload && !lookupTrack(text)) prewarmPronunciation(text)
  }, [text, preload])

  function speak() {
    if (current.current) { current.current(); return }
    stopPlayback?.()
    setError('')
    notify?.('')
    const controller = new AbortController()
    const stop = () => {
      if (current.current !== stop) return
      current.current = null
      if (stopPlayback === stop) stopPlayback = undefined
      controller.abort()
      setStatus('idle')
    }
    current.current = stopPlayback = stop
    setStatus('loading')
    playPronunciation(text, {
      signal: controller.signal,
      start: () => setStatus('playing'),
      end: message => {
        if (current.current !== stop) return
        stop()
        if (message) (notify ?? setError)(message)
      },
    }, lookupTrack(text))
  }
  const playing = status === 'playing'
  const loading = status === 'loading'
  const hint = playing ? '停止朗读' : loading ? '正在准备发音，点按取消' : label
  return <span className={'listen' + (className ? ' ' + className : '')} data-speech={status}>
    <button type="button" className="icon-button" aria-label={hint} title={hint} aria-busy={loading} onClick={speak}>
      {playing ? <Square size={14} fill="currentColor"/> : loading ? <LoaderCircle size={17} className="listen-loading"/> : <Volume2 size={18}/>}
    </button>
    {error && <small role="status">{error}</small>}
  </span>
}

export function SenseContent({ sense, masked = false, mnemonics = true, preload = false }: { sense: Sense; masked?: boolean; mnemonics?: boolean; preload?: boolean }) {
  return <div className="sense-content">
    {!masked && sense.en && <p className="definition-en">{sense.en}</p>}
    {sense.examples.map((example, index) => <blockquote key={index}>
      <div className="listen-row"><p lang="en"><ExampleText text={example.en}/></p>{example.en.trim() && <Listen text={example.en} label="朗读例句" preload={preload && index===0}/>}</div>
      {!masked && example.zh && <p>{example.zh}</p>}
      {!masked && example.source && <cite>{example.source}</cite>}
    </blockquote>)}
    {!masked && mnemonics && (sense.mnemonic || sense.soundHint) && <div className="mnemonic">
      {sense.mnemonic && <p><strong>助记</strong>{sense.mnemonic}</p>}
      {sense.soundHint && <details className="sound-hint"><summary>查看谐音</summary>
        <p>{sense.soundHint} <small>仅供联想，发音请听原词</small></p></details>}
    </div>}
    {!masked && sense.evidence.length > 0 && <div className="exam-tags">{sense.evidence.map((claim, index) => <details key={index} className="exam-evidence">
      <summary className="chip">{claim.exam}{claim.count === undefined ? ' · 有出处' : ` · ${claim.metric} ${claim.count} 次`}</summary>
      <p className="hint">{claim.source}{claim.period ? ` · ${claim.period}` : ''}</p>
    </details>)}</div>}
  </div>
}

export function EntryPreview({ entry, mnemonics }: { entry: Entry; mnemonics?: boolean }) {
  return <>
    <div className="listen-row"><Word as="h3" text={entry.word}/><Listen text={entry.word} label="朗读词头"/></div>
    {entry.senses.map(s => <article key={s.id}>
      <span className="chip">{s.origin === 'supplement' ? '补充' : chapterLabel(entry.chapter)}</span> {s.ipa && '/'+s.ipa+'/'}
      <strong>{s.pos} {s.zh}</strong>
      <SenseContent sense={s} mnemonics={mnemonics}/>
    </article>)}
  </>
}
