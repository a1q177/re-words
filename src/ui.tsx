import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { BookOpen, ChevronDown, Square, Volume2, X } from 'lucide-react'
import type { Sense } from './model.ts'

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

export function Select({ label, value, change, children }: { label: string; value: string; change: (value: string) => void; children: ReactNode }) {
  return <label className="control">
    <span>{label}</span><span className="select-wrap">
      <select aria-label={label} value={value} onChange={(event) => change(event.target.value)}>{children}</select>
      <ChevronDown size={16} aria-hidden/>
    </span>
  </label>
}

export function Dialog({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} aria-labelledby={titleId} className={wide ? 'dialog wide-dialog' : 'dialog'} onCancel={(event) => {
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
function lookupTrack(text: string) {
  if (!bank) {
    const source = document.getElementById('local-speech')
    if (!source) return
    bank = new Map(Object.entries(JSON.parse(source.textContent || '{}') as Record<string, string>))
    source.textContent = ''
  }
  return bank.get(text)
}

export function Listen({ text, label }: { text: string; label: string }) {
  const [error, setError] = useState('')
  const [playing, setPlaying] = useState(false)
  const current = useRef<(() => void) | null>(null)
  useEffect(() => { window.speechSynthesis?.getVoices() }, [])
  useEffect(() => () => {
    current.current?.()
  }, [text])
  function speak() {
    if (current.current) { current.current(); return }
    stopPlayback?.()
    setError('')
    const track = lookupTrack(text)
    const begin = (cancel: () => void) => {
      const stop = () => {
        if (current.current !== stop) return
        current.current = null
        stopPlayback = undefined
        setPlaying(false)
        cancel()
      }
      current.current = stopPlayback = stop
      setPlaying(true)
      return stop
    }
    if (track) {
      const audio = new Audio('data:audio/mpeg;base64,' + track)
      const stop = begin(() => { audio.pause(); audio.onended = null })
      audio.onended = stop
      void audio.play().catch(() => {
        if (current.current === stop) { stop(); setError('无法播放，请检查浏览器的音频权限。') }
      })
      return
    }
    const synth = window.speechSynthesis
    const voices = synth?.getVoices().filter(v => v.localService && /^en[-_]/i.test(v.lang))
    const voice = voices?.find(v => v.lang === 'en-GB') ?? voices?.[0]
    if (!voice) {
      setError('未找到本机英语语音，请稍后再试，或在系统中安装英语语音。')
      return
    }
    const utterance = new SpeechSynthesisUtterance(text.replace(/\bsb\./g, 'somebody').replace(/\bsth\./g, 'something'))
    const stop = begin(() => {
      utterance.onend = null
      utterance.onerror = null
      synth.cancel()
    })
    utterance.voice = voice
    utterance.lang = voice.lang
    utterance.rate = 0.9
    utterance.onerror = event => {
      if (!['interrupted','canceled'].includes(event.error)) setError('朗读未成功，请检查系统英语语音。')
      stop()
    }
    utterance.onend = stop
    synth.speak(utterance)
  }
  return <span className="listen"><button className="icon-button" aria-label={playing ? '停止朗读' : label} title={playing ? '停止朗读' : label} onClick={speak}>{playing ? <Square size={14} fill="currentColor"/> : <Volume2 size={18}/>}</button>
    {error && <small role="status">{error}</small>}</span>
}

export function SenseContent({ sense, masked = false, mnemonics = true }: { sense: Sense; masked?: boolean; mnemonics?: boolean }) {
  return <div className="sense-content">
    {!masked && sense.en && <p className="definition-en">{sense.en}</p>}
    {sense.examples.map((example, index) => <blockquote key={index}>
      <div className="listen-row"><p lang="en">{example.en}</p><Listen text={example.en} label="朗读例句"/></div>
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
