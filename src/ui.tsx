import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { BookOpen, ChevronDown, Hand as HandIcon, LoaderCircle, Square, Volume2, X } from 'lucide-react'
import type { Sense } from './model.ts'
import { pronunciationSources } from './pronunciation.ts'
import type { PronunciationSource } from './pronunciation.ts'
import { acquireAudio, forgetAudio, isAudioCached, prewarmPronunciation, rememberPronunciationSource } from './audioCache.ts'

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
  const [playing, setPlaying] = useState(false)
  const [loading, setLoading] = useState(false)
  const current = useRef<(() => void) | null>(null)
  useEffect(() => { window.speechSynthesis?.getVoices() }, [])
  useEffect(() => () => {
    current.current?.()
  }, [text])
  useEffect(() => {
    if (!preload || lookupTrack(text)) return
    prewarmPronunciation(text)
  }, [text, preload])
  function speak() {
    if (current.current) { current.current(); return }
    stopPlayback?.()
    setError('')
    notify?.('')
    const report = (message: string) => { if (notify) notify(message); else setError(message) }
    const track = lookupTrack(text)
    let markStarted: (() => void) | null = null
    const begin = (cancel: () => void) => {
      const stop = () => {
        if (current.current !== stop) return
        current.current = null
        stopPlayback = undefined
        markStarted = null
        setPlaying(false)
        setLoading(false)
        cancel()
      }
      current.current = stopPlayback = stop
      setPlaying(false)
      setLoading(true)
      markStarted = () => { if (current.current === stop) { setLoading(false); setPlaying(true) } }
      return stop
    }
    const started = () => markStarted?.()
    if (track) {
      const audio = new Audio('data:audio/mpeg;base64,' + track)
      const stop = begin(() => { audio.pause(); audio.onended = null; audio.onplaying = null; audio.onerror = null })
      audio.onplaying = started
      audio.onended = stop
      audio.onerror = () => { if (current.current === stop) { stop(); report('无法播放，请检查浏览器的音频权限。') } }
      void audio.play().catch(() => {
        if (current.current === stop) { stop(); report('无法播放，请检查浏览器的音频权限。') }
      })
      return
    }
    const speakLocally = () => {
      const synth = window.speechSynthesis
      const voices = synth?.getVoices().filter(v => v.localService && /^en[-_]/i.test(v.lang))
      const voice = voices?.find(v => v.lang === 'en-GB') ?? voices?.[0]
      if (!voice) {
        report('暂时无法播放发音，请检查网络后重试，或在系统中安装英语语音。')
        return
      }
      const utterance = new SpeechSynthesisUtterance(text.replace(/\bsb\./g, 'somebody').replace(/\bsth\./g, 'something'))
      const stop = begin(() => {
        utterance.onend = null
        utterance.onerror = null
        utterance.onstart = null
        synth.cancel()
      })
      utterance.voice = voice
      utterance.lang = voice.lang
      utterance.rate = 0.9
      utterance.onstart = started
      utterance.onerror = event => {
        if (!['interrupted','canceled'].includes(event.error)) report('朗读未成功，请检查系统英语语音。')
        stop()
      }
      utterance.onend = stop
      synth.speak(utterance)
    }

    // Public builds have no embedded dictionary audio. Cached clips are tried even
    // offline; uncached online sources are tried when a connection is available.
    const available = pronunciationSources(text)
    if (!available.length) { speakLocally(); return }
    const playSources = (sources: PronunciationSource[]) => {
    let cancelled = false
    let player: HTMLAudioElement | null = null
    let timer = 0
    let attempt = 0
    const stop = begin(() => {
      cancelled = true
      attempt += 1
      window.clearTimeout(timer)
      if (!player) return
      player.onplaying = player.onended = player.onerror = null
      player.pause()
      player = null
    })
    const next = () => {
      if (cancelled) return
      const source = sources.shift()
      if (!source) { stop(); speakLocally(); return }
      const mine = ++attempt
      let startedThis = false
      let failed = false
      const giveUp = () => {
        if (failed || cancelled || mine !== attempt) return
        failed = true
        window.clearTimeout(timer)
        if (player) {
          player.onplaying = player.onended = player.onerror = null
          player.pause()
          player = null
        }
        next()
      }
      // A cold clip must be fetched with no Referer before the media element is
      // created; wait for that preparation here, then play from the cached clip.
      timer = window.setTimeout(giveUp, 8000)
      void acquireAudio(source).then(audio => {
        if (cancelled || failed || mine !== attempt) { audio?.pause(); return }
        if (!audio) { giveUp(); return }
        player = audio
        try { audio.currentTime = 0 } catch { /* A freshly loading clip starts at zero anyway. */ }
        audio.onplaying = () => {
          if (cancelled || mine !== attempt) return
          startedThis = true
          window.clearTimeout(timer)
          started()
          rememberPronunciationSource(source)
        }
        audio.onended = () => { if (!cancelled && mine === attempt) stop() }
        audio.onerror = () => {
          if (cancelled || mine !== attempt) return
          if (startedThis) { stop(); report('朗读中断，请重试。') }
          else { forgetAudio(source.url, audio); giveUp() }
        }
        void audio.play().catch(error => {
          if (cancelled || mine !== attempt || failed) return
          if (startedThis) { stop(); report('朗读中断，请重试。') }
          else {
            if (error instanceof DOMException && error.name === 'NotSupportedError') forgetAudio(source.url, audio)
            giveUp()
          }
        })
      }).catch(giveUp)
    }
    next()
    }
    if (navigator.onLine === false) {
      void Promise.all(available.map(async source => await isAudioCached(source.url) ? source : null)).then(hits => {
        if (current.current || stopPlayback) return
        const cached = hits.filter((source): source is PronunciationSource => Boolean(source))
        if (cached.length) playSources(cached)
        else speakLocally()
      })
    } else playSources(available)
  }
  const hint = playing ? '停止朗读' : loading ? '正在准备发音' : label
  return <span className={'listen' + (className ? ' ' + className : '')}><button className="icon-button" aria-label={hint} title={hint} aria-busy={loading} onClick={speak}>{playing ? <Square size={14} fill="currentColor"/> : loading ? <LoaderCircle size={17} className="listen-loading"/> : <Volume2 size={18}/>}</button>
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
