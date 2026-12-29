import { ExampleText, StarButton } from './WordActions.tsx'
import { LookupButton } from './Lookup.tsx'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent } from 'react'
import { Layers, Pencil } from 'lucide-react'
import { CardThemeButton } from './CardThemePicker.tsx'
import { CardArt } from './CardArt.tsx'
import { readCardTheme } from './cardThemes.ts'
import { resolveItem } from './model.ts'
import type { Book, Data, Entry, Session } from './model.ts'
import { chapterLabel, embeddedSpeech, HandToggle, Listen, type Handedness } from './ui.tsx'
import { Word } from './Word.tsx'
import { isSwipeControl, resistedDrag, scrollingVertically, swipeCommit, swipeOriginAllowed } from './gesture.ts'
import { prefetchPronunciations } from './audioCache.ts'
import { readDeckOptions } from './deckOptions.ts'

type Props = {
  data: Data; book: Book; session: Session; jump: (position: number) => void
  edit: (bookId: string, entry: Entry) => void; hand: Handedness; setHand: (hand: Handedness) => void
}

// Reading mode's card browser. It reuses the review deck's paper, sleeves, typography
// and audio components, but never flips or grades: the full entry is always visible.
export function BrowseCards({ data, book, session, jump, edit, hand, setHand }: Props) {
  const { position, items } = session
  const item = items[position]
  const { entries, word } = resolveItem(book, item)
  const entry = entries[0]
  const senses = entries.flatMap(owner => owner.senses.filter(s => s.origin === 'book' || session.includeSupplements)
    .map(sense => ({ owner, sense })))
  const [shift, setShift] = useState(0)
  const [theme,setTheme]=useState(readCardTheme)
  const [device] = useState(readDeckOptions)
  const [phase, setPhase] = useState<'idle' | 'drag' | 'leaving' | 'entering'>('idle')
  const [audioNotice, setAudioNotice] = useState('')
  const drag = useRef<{ x: number; y: number; pointer: number; startedAt: number } | null>(null)
  const pending = useRef<'next' | 'prev' | null>(null)
  const lastPosition = useRef(position)
  const timer = useRef(0)

  useEffect(() => {
    if (!audioNotice) return
    const notice = window.setTimeout(() => setAudioNotice(''), 4500)
    return () => window.clearTimeout(notice)
  }, [audioNotice])
  useEffect(() => () => window.clearTimeout(timer.current), [])
  useEffect(() => {
    if (embeddedSpeech() || navigator.onLine === false) return
    const ahead = items.slice(position, position + 4).map(next => resolveItem(book, next).word)
    prefetchPronunciations(ahead)
  }, [book, items, position])

  // Enter from the side matching the swiped direction; the outgoing card used the other side.
  useLayoutEffect(() => {
    const previous = lastPosition.current
    if (previous === position) return
    lastPosition.current = position
    window.clearTimeout(timer.current)
    const direction = pending.current ?? (position > previous ? 'next' : 'prev')
    pending.current = null
    setAudioNotice('')
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setPhase('idle'); setShift(0); return }
    setPhase('entering')
    setShift((direction === 'next' ? 1 : -1) * Math.max(window.innerWidth, 480))
    let first = 0, second = 0
    first = requestAnimationFrame(() => { second = requestAnimationFrame(() => { setPhase('idle'); setShift(0) }) })
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second) }
  }, [position])

  if (!item || !entry) return null

  const slide = (direction: 'next' | 'prev') => {
    if (phase === 'leaving' || phase === 'entering') return
    const target = direction === 'next' ? position + 1 : position - 1
    if (target < 0) { setPhase('idle'); setShift(0); return }
    pending.current = direction
    setPhase('leaving')
    setShift((direction === 'next' ? -1 : 1) * Math.max(window.innerWidth, 480))
    const wait = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 230
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => jump(target), wait)
  }
  const pointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (phase !== 'idle' || !event.isPrimary || event.button !== 0) return
    if (isSwipeControl(event.target)) return
    if (event.pointerType === 'touch' && !swipeOriginAllowed(event.clientX, window.innerWidth, window.visualViewport?.scale)) return
    drag.current = { x: event.clientX, y: event.clientY, pointer: event.pointerId, startedAt: performance.now() }
    event.currentTarget.setPointerCapture(event.pointerId)
    setPhase('drag')
  }
  const pointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current
    if (!start || event.pointerId !== start.pointer) return
    const dx = event.clientX - start.x, dy = event.clientY - start.y
    if (scrollingVertically(dx, dy)) { pointerCancel(); return }
    setShift(resistedDrag(dx, Math.min(window.innerWidth * .6, 300)))
  }
  const pointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current
    if (!start || event.pointerId !== start.pointer) return
    drag.current = null
    const dx = event.clientX - start.x, dy = event.clientY - start.y
    if (swipeCommit(dx, dy, event.currentTarget.clientWidth, performance.now() - start.startedAt)) slide(dx < 0 ? 'next' : 'prev')
    else { setPhase('idle'); setShift(0) }
  }
  const pointerCancel = () => { drag.current = null; setPhase('idle'); setShift(0) }
  const pointerLost = () => { if (drag.current) pointerCancel() }

  const place = String(position + 1).padStart(3, '0')
  const many = senses.length > 1
  return <section className={'table-view browse-stage hand-' + hand} aria-label="全览卡片"
    data-card-theme={theme} data-size={device.cardSize} data-font={device.cardFont}
    onTouchStartCapture={event => { if (event.touches.length > 1) pointerLost() }}>
    <div className="browse-bar">
      <span className="browse-title"><Layers size={16}/><strong>全览卡片</strong><small>左滑下一词 · 右滑上一词</small></span>
      <CardThemeButton place="browse" theme={theme} change={setTheme}/>
      <HandToggle hand={hand} onChange={setHand}/>
    </div>
    <div className="stack browse-stack">
      <div className="sleeve saffron" aria-hidden="true"/><div className="sleeve pine" aria-hidden="true"/>
      <div className={'hand browse-hand ' + phase} style={{ '--drag': shift + 'px', '--tilt': Math.max(-8, Math.min(8, shift * .035)) + 'deg' } as CSSProperties}
        onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerCancel} onLostPointerCapture={pointerLost}>
        <article className="flashcard browse-card">
          <div className="stamp-row browse-stamp">
            <span>№ {place}</span>
            <span className="browse-chapter">{chapterLabel(entry.chapter)}</span>
            <StarButton bookId={book.id} entry={entry}/><LookupButton word={word}/><button className="icon-button" aria-label="校对词条" title="校对词条" onClick={() => edit(book.id, entry)}><Pencil size={17}/></button>
          </div>
          <div className="answer-center browse-answer">
            <div className="word-speech"><Word key={theme} className="face-word" text={word} min={21}/><Listen text={word} label="朗读词头" notify={setAudioNotice} preload/></div>
            {senses.map(({ owner, sense }, index) => <section key={sense.id} className={'card-answer browse-sense' + (many ? ' multiple' : '')}>
              {(many || sense.origin === 'supplement' || owner.flags.length > 0) && <div className="card-sense-head">
                {many && <b className="card-sense-number">{index + 1}</b>}
                {sense.origin === 'supplement' && <span className="card-sense-origin">补充义项</span>}
                {owner.flags.length > 0 && <span className="card-sense-origin warn">待核对</span>}
              </div>}
              {sense.ipa && <span className="ipa">/{sense.ipa}/</span>}
              <strong>{sense.pos && <em>{sense.pos} </em>}{sense.zh || sense.en || '释义待补充'}</strong>
              {sense.examples.filter(ex => ex.en.trim()).map((ex, exIndex) => <div className="ex-lines" key={exIndex}>
                <div><p lang="en"><ExampleText text={ex.en}/></p><Listen text={ex.en} label="朗读例句" notify={setAudioNotice} preload={index===0&&exIndex===0}/></div>
                {ex.zh && <p>{ex.zh}</p>}
                {ex.source && <cite>{ex.source}</cite>}
              </div>)}
              {data.settings.mnemonics && sense.mnemonic && <p className="ink-note">助记 · {sense.mnemonic}</p>}
              {data.settings.mnemonics && sense.soundHint && <p className="ink-note">近音 · {sense.soundHint}（仅供联想）</p>}
            </section>)}
          </div>
          {entry.mark?.note && <p className="browse-note">批注 · {entry.mark.note}</p>}
          <div className="browse-watermark" aria-hidden="true"><CardArt theme={theme}/></div>
        </article>
      </div>
      {audioNotice && <div className="audio-notice" role="status">{audioNotice}</div>}
    </div>
  </section>
}
