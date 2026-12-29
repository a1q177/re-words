import { GlassButton, GlassLink } from './GlassControls.tsx'
import { useMemo, useRef, useState } from 'react'
import { BookOpenText, CheckCircle2, Undo2, WalletCards } from 'lucide-react'
import { Writing } from './Practice.tsx'
import { Cards } from './Cards.tsx'
import { Swipe, type PadMode } from './swipe.ts'
import { Reader } from './Reader.tsx'
import { canResumeSelfTest, ratingLabels, sessionKind, startCards, startReading, studyOrder, targetKey, unfinishedSessions } from './model.ts'
import { rotateToFront } from './picker.ts'
import { createCardLookup } from './cardDeck.ts'
import type { Book, Data, Entry, Rating, Session } from './model.ts'
import { bookUrl } from './Dashboard.tsx'
import { option, remember } from './preferences.ts'
import { SessionChoice } from './SessionChoice.tsx'
import { Empty, type Handedness } from './ui.tsx'
import type { KnownPeekInfo } from './KnownPeek.tsx'

type Edit = (bookId: string, entry: Entry) => void

export function Study({ data, start, move, rate, pick, shuffle, undo, edit, setMask, toggleExtra, setPad, annotate }: {
  annotate: (entry: Entry, mark: NonNullable<Entry['mark']>) => void; setPad: (mode: PadMode) => void
  data: Data; start: (session: Session) => void; move: (sessionId: string, position: number) => void;
  rate: (sessionId: string, position: number, rating: Rating | "continue", showAnswer?: boolean) => void; undo: () => void; edit: Edit; setMask: (mask: boolean) => void;
  pick: (sessionId: string, position: number, index: number) => void;
  shuffle: () => void;
  toggleExtra: (sessionId: string, senseId: string) => void;
}) {
  const [gesture] = useState(() => new Swipe())
  const [hand, setHandState] = useState<Handedness>(() => option('hand', ['left', 'right'] as const, 'right'))
  const changeHand = (value: Handedness) => { setHandState(value); remember('hand', value) }
  const [pendingTest, setPendingTest] = useState<Session>()
  const [knownPeek, setKnownPeek] = useState<(KnownPeekInfo & { position: number }) | null>(null)
  const lookup = useMemo(() => createCardLookup(data.books), [data.books])
  const peekId = useRef(0)
  const pad = { gesture, mode: data.settings.touchpad ?? 'natural', change: setPad }
  const session = data.session
  if (!session) return <div className="panel"><Empty icon={<BookOpenText size={24}/>} title="还没有学习任务" text="先在词书中选一个章节或字母范围。"
    action={<GlassLink className="button primary" href="#/books">打开词书</GlassLink>}/></div>
  const item = session.items[session.position]
  const book = data.books.find((candidate) => candidate.id === (item?.target.bookId ?? session.scope?.bookId))
  const jump = (position: number) => move(session.id, position)
  const sessionBook = session.scope ? data.books.find(({ id }) => id === session.scope?.bookId) : undefined
  const parkedBookOf = (mode: Session['mode']) => sessionBook && unfinishedSessions(data).find(candidate =>
    candidate.id !== session.id && sessionKind(candidate) === mode && candidate.scope?.bookId === sessionBook.id)
  const parkedCards = parkedBookOf('cards')
  const parkedBook = parkedBookOf('book')
  const openCards = sessionBook && session.scope ? () => {
    if (parkedCards && canResumeSelfTest(session,parkedCards)) { start(parkedCards); return }
    const next = studyOrder(startCards(sessionBook, session.scope!, 'example', session.includeSupplements,
      session.extraSenseIds), !!session.shuffled)
    if (parkedCards && next.items.length) setPendingTest(next)
    else start(next)
  } : undefined
  const chooseTest = pendingTest && parkedCards && <SessionChoice selfTest previous={parkedCards}
    next={pendingTest} start={start} close={()=>setPendingTest(undefined)}/>
  const openBook = sessionBook && session.scope ? () => {
    if (parkedBook) { start(parkedBook); return }
    const reading = studyOrder(startReading(sessionBook, session.scope!, session.includeSupplements), !!session.shuffled)
    const index = reading.items.findIndex(row=>row.entryIds.some(id=>item?.entryIds.includes(id)))
    start(reading.shuffled && index > 0 ? { ...reading, items:rotateToFront(reading.items,index) }
      : { ...reading, position:Math.max(0,index) })
  } : undefined
  const practice = session.purpose && ['starred','mistakes','spelling','dictation'].includes(session.purpose)
  const back = practice ? '#/practice/'+session.purpose : sessionBook ? bookUrl(sessionBook) : '#/review'
  if (session.mode === 'book' && item && book) {
    return <><Reader key={session.id} data={data} book={book} session={session} pad={pad} jump={jump} shuffle={shuffle}
      edit={edit} setMask={setMask} toggleExtra={id=>toggleExtra(session.id,id)} annotate={annotate} openCards={openCards}
      hand={hand} setHand={changeHand}/>{chooseTest}</>
  }
  const showing = Math.min(session.items.length, session.position + 1)
  const progress = session.items.length ? Math.min(100, session.position / session.items.length * 100) : 0
  if (session.mode === 'cards' && item && book && lookup(item).entries.length) {
    if (session.purpose==='spelling'||session.purpose==='dictation') {
      const {entries,word}=lookup(item)
      return <Writing key={session.id+'-'+session.position} session={session} entries={entries} word={word}
        bookId={book.id} rate={rating=>rate(session.id,session.position,rating)} undo={undo}/>
    }
    const visiblePeek = knownPeek?.sessionId === session.id && knownPeek.position === session.undo?.position ? knownPeek : null
    // Save the rating in the same interaction, even if the learner exits during the
    // animation. Only the displayed card lags behind the committed session.
    const shown = visiblePeek?.fresh ? { ...session, position: visiblePeek.position } : session
    return <Cards key={shown.id + '-' + shown.position + '-' + (shown.pickSeq ?? 0)} lookup={lookup}
      item={shown.items[shown.position]} session={shown} events={data.events} pad={pad}
      showMnemonic={data.settings.mnemonics} openBook={openBook} hand={hand} setHand={changeHand}
      knownPeek={visiblePeek}
      onKnown={(word,meaning)=>{
        setKnownPeek({id:++peekId.current,sessionId:session.id,position:session.position,word,meaning,fresh:true})
        rate(session.id,session.position,'known')
      }}
      onKnownDealt={()=>setKnownPeek(current=>current?{...current,fresh:false}:current)}
      pick={(position,index)=>{setKnownPeek(null);pick(session.id,position,index)}}
      shuffle={shuffle}
      rate={(rating,show) => { if(rating!=='known')setKnownPeek(null); rate(session.id, session.position, rating,show) }}
      undo={()=>{setKnownPeek(null);undo()}} edit={edit}/>
  }
  return <div className="study-shell">
    {chooseTest}
    <div className="study-top"><div><p className="context-label"><a href={back}>{practice ? '专项练习' : session.scope ? '词书详情' : '复习'}</a> / {session.mode === 'book' ? '书本学习' : practice ? '练习结果' : '记忆卡片'}</p>
      <h1>{session.title}</h1></div>
      {session.mode === 'book' && item && openCards && <GlassButton className="button secondary" onClick={openCards}><WalletCards size={18}/> 切换卡片</GlassButton>}
    </div>
    {item && <div className="study-progress"><div className="progress-track" role="progressbar" aria-label="本轮进度"
      aria-valuemin={0} aria-valuemax={session.items.length} aria-valuenow={session.position}><span style={{ width: `${progress}%` }}/></div>
      <span>{showing} / {session.items.length}</span></div>}
    {!item ? <Finish data={data} session={session} back={back} openCards={openCards} undo={()=>{setKnownPeek(null);undo()}}/>
      : <Empty title="这条内容已被移除" text="可以跳过这条内容继续学习。"
        action={<GlassButton className="button primary" onClick={() => jump(session.position + 1)}>跳过</GlassButton>}/>}
  </div>
}

function Finish({ data, session, back, openCards, undo }: { data: Data; session: Session; back: string; openCards?: () => void; undo: () => void }) {
  const practice = back.startsWith('#/practice/')
  const events = new Map(data.events.filter((event) => event.sessionId === session.id).map((event) => [targetKey(event.target), event]))
  const counts = { known: 0, hard: 0, again: 0 }
  for (const event of events.values()) counts[event.rating]++
  return <section className="panel finish">
    <span className="empty-icon"><CheckCircle2 size={28}/></span>
    <h2>{session.mode === 'book' ? '这一组词读完了' : practice ? '这轮练习已完成' : '这轮卡片已完成'}</h2>
    <p>{session.mode === 'book' ? `已浏览 ${session.items.length} 个词，可以用卡片检查回忆情况。`
      : `已为 ${events.size} 个词条安排下次复习。`}</p>
    {session.mode === 'cards' && <div className="finish-stats">{(['known', 'hard', 'again'] as const).map((rating) =>
      <div key={rating} className={rating}><strong>{counts[rating]}</strong><span>{ratingLabels[rating]}</span></div>)}</div>}
    <div className="actions">{session.mode === 'cards' && session.undo && <GlassButton className="button secondary" onClick={undo}><Undo2 size={17}/> 撤销上一题</GlassButton>}
      <GlassLink className="button secondary" href="#/">回到主页</GlassLink>
      {practice && <GlassLink className="button secondary" href={back}>返回专项练习</GlassLink>}
      {session.scope && <GlassLink className="button secondary" href={back}>返回词书</GlassLink>}
      {session.mode === 'book' && openCards ? <GlassButton className="button primary" onClick={openCards}><WalletCards size={18}/> 开始卡片检验</GlassButton>
        : <GlassLink className="button primary" href="#/review">查看复习</GlassLink>}</div>
  </section>
}
