import { BookOpen, BookOpenText, CalendarDays, CheckCheck, Files, Layers3, Plus, RotateCcw, Upload, WalletCards } from 'lucide-react'
import type { Book, Data } from './model.ts'
import { getReviewQueue, groupEntries } from './model.ts'
import { dateLabel, Empty, numberLabel, sameDay } from './ui.tsx'
import { useReviewClock } from './Curve.tsx'

export function bookUrl(book: Book) { return `#/books/${encodeURIComponent(book.id)}` }

export function BookTile({ book, studied }: { book: Book; studied: number }) {
  const words = groupEntries(book.entries).length
  const sections = new Set(book.entries.map((entry) => entry.chapter).filter(Boolean)).size
  return <a className="book-tile" href={bookUrl(book)}>
    <span className={book.demo ? 'book-cover blue-cover' : 'book-cover green-cover'}><BookOpenText size={28}/></span>
    <span className="book-tile-main"><strong>{book.title}</strong>
      <span>{numberLabel(words)} 个词{sections ? ` · ${sections} 个小节` : ''}</span>
      <span className="book-progress"><span style={{ width: `${Math.min(100, words ? studied / words * 100 : 0)}%` }}/></span>
    </span>
    <span className="book-tile-end">{book.demo ? <span className="chip chip-muted">示例</span> : <span>打开词书</span>}</span>
  </a>
}

export function Dashboard({ data }: { data: Data }) {
  const current = useReviewClock()
  const due = getReviewQueue(data, 'due', current).length
  const todayReviews = data.events.filter((event) => sameDay(event.occurredAt, current)).length
  const allWords = data.books.reduce((total, book) => total + groupEntries(book.entries).length, 0)
  const recent = [...data.books].reverse()
  const canContinue = data.session && data.session.position < data.session.items.length
  const mainHref = canContinue ? '#/study' : (recent[0] ? bookUrl(recent[0]) : '#/import')
  return <>
    <section className="dashboard-heading">
      <p className="today"><CalendarDays size={15}/> {dateLabel(current)} · 学习主页</p>
      <h1>今天，翻几页。</h1>
      <p className="page-intro">把手边的词，变成记得住的词。</p>
    </section>
    <section className="hero">
      <div className="hero-copy">
        <span className="hero-kicker"><BookOpenText size={16}/> {canContinue ? '上次学习' : '你的词汇书'}</span>
        <h2>{canContinue ? data.session!.title : recent[0]?.title || '从一本词书开始'}</h2>
        <p>{canContinue ? `已完成 ${data.session!.position} / ${data.session!.items.length}，可以接着上次的位置。` : recent[0] && !recent[0].demo ? `${numberLabel(recent[0].entries.length)} 条记录 · 按章节或字母学习` : '选一个章节，像翻书一样读词，再用卡片检验记忆。'}</p>
        <div className="hero-actions"><a className="button primary" href={mainHref}>
          <BookOpen size={18}/> {canContinue ? '继续学习' : (recent.length ? '开始学习' : '导入词书')}
        </a>{(recent.length > 0 || canContinue) && <a className="button secondary hero-secondary" href="#/import"><Upload size={17}/> 导入词汇</a>}</div>
      </div>
      <div className="hero-art" aria-hidden="true"><span className="art-orbit orbit-one"/><span className="art-orbit orbit-two"/>
        <span className="art-flare flare-one">✦</span><span className="art-flare flare-two">✧</span>
        <div className="art-card art-card-behind"/><div className="art-card art-card-front"><i/><span>Aa</span><b/><b/><b/></div>
      </div>
    </section>
    <div className="metric-grid">
      <a className="metric" href="#/review"><span className="metric-icon blue"><RotateCcw size={20}/></span>
        <span><span className="metric-label">到期复习</span><strong>{numberLabel(due)} <small>张卡片</small></strong></span>
      </a>
      <a className="metric" href="#/review"><span className="metric-icon green"><CheckCheck size={21}/></span>
        <span><span className="metric-label">今日练习</span><strong>{numberLabel(todayReviews)} <small>次</small></strong></span>
      </a>
      <a className="metric" href="#/books"><span className="metric-icon violet"><Layers3 size={20}/></span>
        <span><span className="metric-label">词书收藏</span><strong>{numberLabel(allWords)} <small>个词</small></strong></span>
      </a>
    </div>
    <div className="panel-grid">
      <section className="panel shelf-panel">
        <div className="section-head"><div><h2>我的词书</h2><p>按章节或字母，选你今天想学的词。</p></div><a className="text-link" href="#/books">查看全部</a></div>
        {recent.length ? <div className="book-list">{recent.slice(0, 2).map((book) => <BookTile key={book.id} book={book} studied={studiedWords(data, book)}/>)}
          <a href="#/import" className="add-book"><Plus size={19}/> 导入自己的词书</a>
        </div> : <Empty title="还没有词书" text="从 TXT 文件导入你的第一本词书。" action={<a className="button primary" href="#/import">导入词书</a>}/>}
      </section>
      <section className="panel routine-panel">
        <div className="section-head"><div><h2>用词书学习</h2><p>两种练习，随时切换。</p></div></div>
        <div className="routine"><span className="routine-icon blue"><BookOpenText size={19}/></span><div><strong>书本模式</strong><p>读释义和例句，盖住中文试着回忆。</p></div></div>
        <div className="routine"><span className="routine-icon violet"><WalletCards size={19}/></span><div><strong>记忆卡片</strong><p>翻卡自评，把要加强的词留给下次。</p></div></div>
      </section>
    </div>
  </>
}

export function studiedWords(data: Data, book: Book) {
  const senses = new Map(book.entries.flatMap((entry) => entry.senses.map((sense) => [sense.id, entry.word.toLowerCase()] as const)))
  return new Set(data.events.filter((event) => event.target.bookId === book.id).map((event) =>
    event.target.kind === 'word' ? event.target.id : senses.get(event.target.id)).filter(Boolean)).size
}

export function Library({ data }: { data: Data }) {
  return <>
    <div className="page-heading"><div><h1>我的词书</h1><p className="page-intro">选择一本词书，继续你的学习。</p></div>
      <a className="button primary" href="#/import"><Plus size={18}/> 导入词书</a></div>
    {data.books.length ? <div className="library-grid">{[...data.books].reverse().map((book) =>
      <BookTile key={book.id} book={book} studied={studiedWords(data, book)}/>)}</div>
      : <section className="panel"><Empty icon={<Files size={23}/>} title="这里还没有词书" text="选几个 TXT 文件，把手里的词汇表导进来。"
        action={<a className="button primary" href="#/import">导入词书</a>}/></section>}
  </>
}
