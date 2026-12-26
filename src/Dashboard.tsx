import { BookOpen, BookOpenText, CalendarDays, CheckCheck, Plus, RotateCcw, WalletCards } from 'lucide-react'
import type { Book, Data } from './model.ts'
import { getReviewQueue, groupEntries } from './model.ts'
import { dateLabel, numberLabel, sameDay } from './ui.tsx'
import { useReviewClock } from './Curve.tsx'
import { College, type Install } from './College.tsx'
import { collegeId } from './pack.ts'
import { recall } from './preferences.ts'

export function bookUrl(book: Book) { return `#/books/${encodeURIComponent(book.id)}` }

export function BookTile({ book, studied }: { book: Book; studied: number }) {
  const words = groupEntries(book.entries).length
  const sections = new Set(book.entries.map((entry) => entry.chapter).filter(Boolean)).size
  return <a className="book-tile" href={bookUrl(book)}>
    <span className={book.demo ? 'book-cover blue-cover' : 'book-cover green-cover'}><BookOpenText size={28}/></span>
    <span className="book-tile-main"><strong>{book.title}</strong>
      <span>{book.id === collegeId && '补充版 · '}{numberLabel(words)} 个词{sections ? ` · ${sections} 个小节` : ''}</span>
      <span className="book-progress"><span style={{ width: `${Math.min(100, words ? studied / words * 100 : 0)}%` }}/></span>
    </span>
    <span className="book-tile-end">{book.demo ? <span className="chip chip-muted">示例</span> : <span>打开词书</span>}</span>
  </a>
}

export function Dashboard({ data, install, resumeCards }: { data: Data; install: Install; resumeCards?: () => void }) {
  const current = useReviewClock()
  const due = getReviewQueue(data, 'due', current).length
  const todayReviews = data.events.filter((event) => sameDay(event.occurredAt, current)).length
  const recent = [...data.books].reverse()
  const cards = [data.session, data.paused].find(session => session?.mode === 'cards' && session.position < session.items.length)
  const anySession = Boolean(data.session || data.paused)
  const offer = !recent.some(book => book.id === collegeId)
  const first = offer && !anySession && recent.every(book => book.demo) && !data.events.length
  const savedBook = recall('last-book')
  const fallbackBookId = (cards?.scope?.bookId ?? cards?.items[0]?.target.bookId ??
    data.session?.scope?.bookId ?? data.session?.items[0]?.target.bookId ?? recent[0]?.id)
  const lastBook = data.books.find(book => book.id === savedBook) ?? data.books.find(book => book.id === fallbackBookId) ?? recent[0]
  const showCards = Boolean(cards && resumeCards)
  const bookClass = showCards ? 'button secondary' : 'button primary'
  return <>
    <section className="dashboard-heading">
      <p className="today"><CalendarDays size={15}/> {dateLabel(current)} · 学习主页</p>
      <h1>今天，翻几页。</h1>
      <p className="page-intro">{first ? '挑一本词书，或导入自己的词汇表。' : '把手边的词，变成记得住的词。'}</p>
    </section>
    {first ? <College install={install} first/> : <section className="hero">
      <div className="hero-copy">
        <span className="hero-kicker"><BookOpenText size={16}/> {showCards ? '记忆卡片' : '你的词书'}</span>
        <h2>{cards?.title ?? lastBook?.title ?? '从一本词书开始'}</h2>
        <p>{cards ? `上次背单词进度：已完成 ${cards.position} / ${cards.items.length}，可以接着上次的位置。` : lastBook ? '还没有未完成的记忆卡片。可以进入词书阅读，或用卡片检验记忆。' : '选一本词书，开始阅读或记忆卡片。'}</p>
        <div className="hero-actions">
          {showCards && <button type="button" className="button primary" onClick={resumeCards}><WalletCards size={18}/>继续背单词<span className="hero-progress">{cards!.position} / {cards!.items.length}</span></button>}
          {lastBook && <a className={bookClass} href={bookUrl(lastBook)} title={`进入上次词书：${lastBook.title}`} aria-label={`进入上次词书：${lastBook.title}`}><BookOpen size={18}/>进入上次词书</a>}
        </div>
      </div>
      <div className="hero-art" aria-hidden="true"><span className="art-orbit orbit-one"/><span className="art-orbit orbit-two"/>
        <span className="art-flare flare-one">✦</span><span className="art-flare flare-two">✧</span>
        <div className="art-card art-card-behind"/><div className="art-card art-card-front"><i/><span>Aa</span><b/><b/><b/></div>
      </div>
    </section>}
    {!first && <div className="metric-grid">
      <a className="metric" href="#/review"><span className="metric-icon blue"><RotateCcw size={20}/></span>
        <span><span className="metric-label">到期复习</span><strong>{numberLabel(due)} <small>张卡片</small></strong></span>
      </a>
      <a className="metric" href="#/review"><span className="metric-icon green"><CheckCheck size={21}/></span>
        <span><span className="metric-label">今日练习</span><strong>{numberLabel(todayReviews)} <small>次</small></strong></span>
      </a>
    </div>}
    {offer && !first && <College install={install}/>}
    {!recent.length ? <div className="first-routines">
      <div className="routine"><span className="routine-icon green"><BookOpenText size={20}/></span><div><strong>书本学习</strong><p>按章节阅读，盖住中文回想词义。</p></div></div>
      <div className="routine"><span className="routine-icon violet"><WalletCards size={20}/></span><div><strong>记忆卡片</strong><p>翻卡自测，按熟悉程度安排复习。</p></div></div>
    </div> : <div className="panel-grid">
      <section className="panel shelf-panel">
        <div className="section-head"><div><h2>我的词书</h2><p>按章节或字母，选你今天想学的词。</p></div><a className="text-link" href="#/books">查看全部</a></div>
        <div className="book-list">{recent.slice(0, 2).map((book) => <BookTile key={book.id} book={book} studied={studiedWords(data, book)}/>)}</div>
      </section>
      <section className="panel routine-panel">
        <div className="section-head"><div><h2>用词书学习</h2><p>两种练习，随时切换。</p></div></div>
        <div className="routine"><span className="routine-icon blue"><BookOpenText size={19}/></span><div><strong>书本模式</strong><p>读释义和例句，盖住中文试着回忆。</p></div></div>
        <div className="routine"><span className="routine-icon violet"><WalletCards size={19}/></span><div><strong>记忆卡片</strong><p>翻卡自评，把要加强的词留给下次。</p></div></div>
      </section>
    </div>}
  </>
}

export function studiedWords(data: Data, book: Book) {
  const senses = new Map(book.entries.flatMap((entry) => entry.senses.map((sense) => [sense.id, entry.word.toLowerCase()] as const)))
  return new Set(data.events.filter((event) => event.target.bookId === book.id).map((event) =>
    event.target.kind === 'word' ? event.target.id : senses.get(event.target.id)).filter(Boolean)).size
}

export function Library({ data, install }: { data: Data; install: Install }) {
  return <>
    <div className="page-heading"><div><h1>我的词书</h1><p className="page-intro">选择一本词书，继续你的学习。</p></div>
      <a className="button primary" href="#/import"><Plus size={18}/> 导入词书</a></div>
    {!data.books.some(book => book.id === collegeId) && <College install={install}/>}
    {!!data.books.length && <div className="library-grid">{[...data.books].reverse().map((book) =>
      <BookTile key={book.id} book={book} studied={studiedWords(data, book)}/>)}</div>}
  </>
}
