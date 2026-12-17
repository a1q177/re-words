import { useEffect, useState } from 'react'
import { BookOpenText, CheckCircle2, Eye, EyeOff, Pencil, Undo2, WalletCards } from 'lucide-react'
import { Cards } from './Cards.tsx'
import { Swipe, type PadMode } from './swipe.ts'
import { PadButton, usePad, type Pad } from './Touchpad.tsx'
import { ratingLabels, resolveItem, startCards, startReading, targetKey, wordKey } from './model.ts'
import type { Book, Data, Entry, Rating, Session, StudyItem } from './model.ts'
import { bookUrl } from './Dashboard.tsx'
import { chapterLabel, Empty, Listen, SenseContent } from './ui.tsx'

type Edit = (bookId: string, entry: Entry) => void

function isInteractive(target: EventTarget | null) {
  return target instanceof Element && Boolean(target.closest('input, textarea, select, button, a, summary, [contenteditable], dialog'))
}

export function Study({ data, start, move, rate, undo, edit, setMask, toggleExtra, setPad }: {
  setPad: (mode: PadMode) => void
  data: Data; start: (session: Session) => void; move: (sessionId: string, position: number) => void;
  rate: (sessionId: string, position: number, rating: Rating | "continue", showAnswer?: boolean) => void; undo: () => void; edit: Edit; setMask: (mask: boolean) => void;
  toggleExtra: (sessionId: string, senseId: string) => void;
}) {
  const [gesture] = useState(() => new Swipe())
  const pad = { gesture, mode: data.settings.touchpad ?? 'natural', change: setPad }
  const session = data.session
  if (!session) return <div className="panel"><Empty icon={<BookOpenText size={24}/>} title="还没有学习任务" text="先在词书中选一个章节或字母范围。"
    action={<a className="button primary" href="#/books">打开词书</a>}/></div>
  const item = session.items[session.position]
  const book = data.books.find((candidate) => candidate.id === (item?.target.bookId ?? session.scope?.bookId))
  const jump = (position: number) => move(session.id, position)
  const sessionBook = session.scope ? data.books.find(({ id }) => id === session.scope?.bookId) : undefined
  const openCards = sessionBook && session.scope ? () => start(startCards(sessionBook, session.scope!, 'example', session.includeSupplements, session.extraSenseIds)) : undefined
  const openBook = sessionBook && session.scope ? () => {
    const reading = startReading(sessionBook, session.scope!, session.includeSupplements)
    const index = reading.items.findIndex(row=>row.entryIds.some(id=>item?.entryIds.includes(id)))
    start({...reading,position:Math.max(0,index)})
  } : undefined
  const back = sessionBook ? bookUrl(sessionBook) : '#/review'
  const showing = Math.min(session.items.length, session.position + 1)
  const progress = session.items.length ? Math.min(100, session.position / session.items.length * 100) : 0
  if (session.mode === 'cards' && item && book && resolveItem(book, item).entries.length) {
    return <Cards key={session.id + '-' + session.position} book={book} item={item} session={session} events={data.events} pad={pad}
      showMnemonic={data.settings.mnemonics} openBook={openBook} back={back}
      rate={(rating,show) => rate(session.id, session.position, rating,show)} undo={undo} edit={edit}/>
  }
  return <div className="study-shell">
    <div className="study-top"><div><p className="context-label"><a href={back}>{session.scope ? '词书详情' : '复习'}</a> / {session.mode === 'book' ? '书本学习' : '记忆卡片'}</p>
      <h1>{session.title}</h1></div>
      {session.mode === 'book' && item && openCards && <button className="button secondary" onClick={openCards}><WalletCards size={18}/> 切换卡片</button>}
    </div>
    {item && <div className="study-progress"><div className="progress-track" role="progressbar" aria-label="本轮进度"
      aria-valuemin={0} aria-valuemax={session.items.length} aria-valuenow={session.position}><span style={{ width: `${progress}%` }}/></div>
      <span>{showing} / {session.items.length}</span></div>}
    {!item ? <Finish data={data} session={session} back={back} openCards={openCards} undo={undo}/>
      : !book || !resolveItem(book, item).entries.length ? <Empty title="这条内容已被移除" text="可以跳过这条内容继续学习。"
        action={<button className="button primary" onClick={() => jump(session.position + 1)}>跳过</button>}/>
        : <Reading key={`${session.id}-${session.position}`} book={book} item={item} pad={pad}
          mask={data.settings.mask} setMask={setMask} showMnemonic={data.settings.mnemonics}
          includeSupplements={session.includeSupplements} canBack={session.position > 0}
          extraSenseIds={session.extraSenseIds ?? []} toggleExtra={(senseId) => toggleExtra(session.id, senseId)}
          previous={() => jump(session.position - 1)} next={() => jump(session.position + 1)} edit={edit}/>}
  </div>
}

function Reading({ book, item, mask, setMask, showMnemonic, includeSupplements, canBack, previous, next, edit, extraSenseIds, toggleExtra, pad }: {
  pad: Pad
  book: Book; item: StudyItem; mask: boolean; setMask: (mask: boolean) => void; showMnemonic: boolean; includeSupplements: boolean;
  canBack: boolean; previous: () => void; next: () => void; edit: Edit;
  extraSenseIds: string[]; toggleExtra: (senseId: string) => void;
}) {
  const { entries, word } = resolveItem(book, item)
  const [revealed, setRevealed] = useState(false)
  const hidden = mask && !revealed
  usePad(pad, left => { if (left) next(); else if (canBack) previous() })
  const selected = new Set(entries.map(({ id }) => id))
  const present = entries.flatMap((entry) => entry.senses.filter((sense) => sense.origin === 'book' || includeSupplements).map((sense) => ({ entry, sense })))
  const other = book.entries.filter((entry) => wordKey(entry.word) === wordKey(word))
    .flatMap((entry) => entry.senses.filter((sense) => !selected.has(entry.id) || (sense.origin === 'supplement' && !includeSupplements)).map((sense) => ({ entry, sense })))
  const sounds = [...new Set(present.map(({ sense }) => sense.ipa).filter(Boolean))]
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.repeat || isInteractive(event.target) || document.querySelector('dialog[open]')) return
      if (event.key === 'ArrowRight') { event.preventDefault(); next() }
      if (event.key === 'ArrowLeft' && canBack) { event.preventDefault(); previous() }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [previous, next, canBack])
  return <>
    <section className="word-sheet">
      <div className="word-sheet-head"><span className="chip chip-blue"><BookOpenText size={15}/> 书本学习</span>
        <button className="button secondary compact" aria-pressed={mask} onClick={() => { setMask(!mask); setRevealed(false) }}>
          {mask ? <EyeOff size={16}/> : <Eye size={16}/>} {mask ? '已遮住释义' : '遮住释义'}
        </button></div>
      <div className="listen-row word-title"><h2 lang="en" className="big-word">{word}</h2><Listen text={word} label="朗读词头"/></div>
      {sounds.length === 1 && <p className="phonetic">/{sounds[0]}/</p>}
      {present.map(({ entry, sense }) => <section className="sense-section" key={sense.id}>
        <div className="sense-head"><div className="tags">{sense.pos && <span className="chip chip-blue">{sense.pos}</span>}
          <span className="chip chip-muted">{sense.origin === 'supplement' ? '补充义项' : chapterLabel(entry.chapter)}</span>
          {sounds.length > 1 && sense.ipa && <span className="sense-sound">/{sense.ipa}/</span>}
          {entry.flags.length > 0 && <span className="chip chip-amber">待核对</span>}</div>
          <button className="icon-button" aria-label={`校对 ${entry.word} ${chapterLabel(entry.chapter)}`} onClick={() => edit(book.id, entry)}><Pencil size={17}/></button></div>
        {hidden ? <button className="answer-cover" onClick={() => setRevealed(true)}><Eye size={17}/> 点击显示释义</button>
          : <h3>{sense.zh || (sense.en ? '英文释义' : '释义待补充')}</h3>}
        <SenseContent sense={sense} masked={hidden} mnemonics={showMnemonic}/>
      </section>)}
      {!hidden && other.length > 0 && <details className="other-senses"><summary>其他章节与补充释义（{other.length}）</summary>
        {other.map(({ entry, sense }) => <section key={sense.id} className="sense-section">
          <div className="sense-head"><span className="chip chip-muted">{sense.origin === 'supplement' ? '补充义项' : chapterLabel(entry.chapter)}</span>
            <button className="icon-button" aria-label={`编辑 ${entry.word} 其他释义`} onClick={() => edit(book.id, entry)}><Pencil size={16}/></button></div>
          {sense.ipa && <p className="sense-sound">{sense.pos} /{sense.ipa}/</p>}
          <h3>{sense.zh || sense.en || '释义待补充'}</h3><SenseContent sense={sense} mnemonics={showMnemonic}/>
          {sense.examples.some((example) => example.en.trim())
            ? <label className="check add-sense-check"><input type="checkbox" checked={extraSenseIds.includes(sense.id)}
              onChange={() => toggleExtra(sense.id)}/> 加入本轮卡片</label>
            : <p className="hint">补充英文例句后，可加入这一义项的卡片。</p>}
        </section>)}</details>}
    </section>
    <div className="study-nav"><button className="button secondary" disabled={!canBack} onClick={previous}>上一词</button>
      <button className="button primary" onClick={next}>下一词</button></div>
    <div className="desktop-shortcuts"><kbd>←</kbd><kbd>→</kbd> 切换词条 <PadButton pad={pad}/></div>
  </>
}

function Finish({ data, session, back, openCards, undo }: { data: Data; session: Session; back: string; openCards?: () => void; undo: () => void }) {
  const events = new Map(data.events.filter((event) => event.sessionId === session.id).map((event) => [targetKey(event.target), event]))
  const counts = { known: 0, hard: 0, again: 0 }
  for (const event of events.values()) counts[event.rating]++
  return <section className="panel finish">
    <span className="empty-icon"><CheckCircle2 size={28}/></span>
    <h2>{session.mode === 'book' ? '这一组词读完了' : '这轮卡片已完成'}</h2>
    <p>{session.mode === 'book' ? `已浏览 ${session.items.length} 个词，可以用卡片检查回忆情况。`
      : `已为 ${events.size} 张卡片安排下次复习。`}</p>
    {session.mode === 'cards' && <div className="finish-stats">{(['known', 'hard', 'again'] as const).map((rating) =>
      <div key={rating} className={rating}><strong>{counts[rating]}</strong><span>{ratingLabels[rating]}</span></div>)}</div>}
    <div className="actions">{session.mode === 'cards' && session.undo && <button className="button secondary" onClick={undo}><Undo2 size={17}/> 撤销上一张</button>}
      <a className="button secondary" href={back}>{session.scope ? '返回词书' : '返回复习'}</a>
      {session.mode === 'book' && openCards ? <button className="button primary" onClick={openCards}><WalletCards size={18}/> 开始卡片检验</button>
        : <a className="button primary" href="#/review">查看复习</a>}</div>
  </section>
}

