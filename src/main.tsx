import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { AlertCircle, BookOpen, Check, CircleHelp, HardDrive, House, LibraryBig, Plus, RotateCcw, Settings2 } from 'lucide-react'
import { Guide } from './Guide.tsx'
import { option, remember } from './preferences.ts'
import { BookPage } from './BookPage.tsx'
import { Dashboard, Library, bookUrl } from './Dashboard.tsx'
import { EntryEditor } from './EntryEditor.tsx'
import { ImportPage } from './ImportPage.tsx'
import { appendImport, makeBook } from './importer.ts'
import { activateSession, continueAfterMiss, pickQueuedCard, rateCard, undoRating, wordKey } from './model.ts'
import type { Book, Data, Entry, Rating, Session } from './model.ts'
import { ReviewPage, SettingsPage } from './ReviewSettings.tsx'
import { loadData, saveData } from './storage.ts'
import type { Guard } from './storage.ts'
import { addCollegeBook, collegeId } from './pack.ts'
import { College } from './College.tsx'
import { Study } from './Study.tsx'
import { Empty } from './ui.tsx'
import './style.css'
import './deck.css'
import './sync.css'
import './edition.css'
import './cards-ux.css'

const navigation = [
  { key: '/', label: '学习主页', mobile: '主页', icon: House },
  { key: '/books', label: '我的词书', mobile: '词书', icon: LibraryBig },
  { key: '/review', label: '复习', mobile: '复习', icon: RotateCcw },
  { key: '/settings', label: '设置与备份', mobile: '设置', icon: Settings2 },
]
const getPath = () => window.location.hash.slice(1) || '/'

function App() {
  const [path, setPath] = useState(getPath)
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [guide, setGuide] = useState(false)
  const [editing, setEditing] = useState<{ bookId: string; entry: Entry } | null>(null)
  const stateRef = useRef<Data | null>(null)
  const writes = useRef<Promise<void>>(Promise.resolve())
  const toastTimer = useRef(0)
  const durable = useRef(true)
  const replacing = useRef(false)

  useEffect(() => {
    let active = true
    loadData(message => { if (active) setError(message) }).then((value) => {
      if (active) {
        stateRef.current = value
        setData(value)
        if (getPath()==='/' && !value.session && !value.events.length && value.books.every(b=>b.demo)
          && option('welcome', ['seen','new'] as const, 'new')==='new') setGuide(true)
      }
    }).catch(() => { if (active) setError('无法读取浏览器中的词书库。请允许网站存储，然后重新加载。') })
    const change = () => { setGuide(false); setPath(getPath()); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', change)
    return () => { active = false; window.removeEventListener('hashchange', change); window.clearTimeout(toastTimer.current) }
  }, [])
  useEffect(() => {
    if (path === '/study') return
    const doc = document as Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> | void }
    if (!doc.fullscreenElement && !doc.webkitFullscreenElement) return
    try {
      const result = doc.exitFullscreen ? doc.exitFullscreen() : doc.webkitExitFullscreen?.()
      if (result) void result.catch(() => undefined)
    } catch { /* The browser may already have left fullscreen. */ }
  }, [path])

  function notify(text: string) {
    setToast(text)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(''), 3500)
  }

  function accept(next: Data) {
    stateRef.current = next
    setData(next)
  }

  function persist(change: (previous: Data) => Data, guard?: Guard) {
    const previous = stateRef.current
    if (!previous || replacing.current) return
    const next = change(previous)
    if (previous === next) return
    if (previous.session !== next.session) next.sessionUpdatedAt = new Date().toISOString()
    accept(next)
    writes.current = writes.current.then(async () => {
      try {
        await saveData(next, previous, guard, !durable.current)
        durable.current = true
        setError('')
      } catch (cause) {
        durable.current = false
        setError(cause instanceof Error && cause.message.includes('标签页') ? cause.message :
          '本次更改和自动备份未能保存。请立即导出备份，再检查浏览器存储空间。')
      }
    })
  }

  async function restore(next: Data, reason: '恢复前' | '合并前' | '删除前' = '恢复前', expected = data) {
    if (!expected || stateRef.current !== expected || replacing.current) throw new Error('本机进度已改变，请重新操作。')
    replacing.current = true
    try {
      await writes.current
      await saveData(next, expected, reason, !durable.current)
      durable.current = true
      setError('')
      accept(next)
      notify(reason === '删除前' ? '已删除词书' : reason === '合并前' ? '本机已合并学习记录' : '已恢复词书与学习进度')
    } catch (e) {
      if (e instanceof Error && e.message.includes('标签页')) throw e
      throw new Error('本机保存失败，原有记录已保留。请导出备份并检查浏览器存储空间。')
    } finally { replacing.current = false }
  }

  function start(session: Session) {
    if (!session.items.length) return
    if (session.scope?.bookId) remember('last-book', session.scope.bookId)
    setToast('')
    persist((previous) => activateSession(previous, session))
    if (getPath() === '/study') window.scrollTo(0, 0)
    window.location.hash = '/study'
  }

  function move(id: string, position: number) {
    persist((previous) => {
      const session = previous.session
      if (!session || session.id !== id || position < 0 || position > session.items.length) return previous
      return { ...previous, session: { ...session, position, undo: undefined } }
    })
    window.scrollTo(0, 0)
  }

  function rate(id: string, position: number, rating: Rating | 'continue', showAnswer = false) {
    persist((previous) => rating === 'continue' ? continueAfterMiss(previous,id,position) :
      rateCard(previous, id, position, rating, new Date(), showAnswer))
    window.scrollTo(0, 0)
  }

  function pick(id: string, position: number, index: number) {
    persist((previous) => pickQueuedCard(previous, id, position, index))
    window.scrollTo(0, 0)
  }

  function edit(bookId: string, entry: Entry) { setEditing({ bookId, entry }) }

  function annotate(entry: Entry, mark: NonNullable<Entry['mark']>) {
    const bookId=stateRef.current?.session?.scope?.bookId
    if (!bookId) return
    const edited={...entry,mark:{...mark, changed:new Date().toISOString()}}
    persist(prior => ({ ...prior, books:prior.books.map(b=>b.id!==bookId?b:{
      ...b,entries:b.entries.map(e=>e.id===entry.id?edited:e),
    }) }), entry.mark?.note && entry.mark.note !== mark.note ? '编辑前' : undefined)
  }

  function saveEntry(bookId: string, entry: Entry) {
    persist((previous) => {
      const book = previous.books.find(({ id }) => id === bookId)
      if (!book) return previous
      const original = book.entries.find(({ id }) => id === entry.id)
      const entries = original ? book.entries.map((candidate) => candidate.id === entry.id ? entry : candidate) : [...book.entries, entry]
      const priorWord = original ? wordKey(original.word) : ''
      const nextWord = wordKey(entry.word)
      const movesWord = priorWord && priorWord !== nextWord && !entries.some((candidate) => wordKey(candidate.word) === priorWord)
      const updateTarget = <T extends { target: { bookId: string; kind: string; id: string } },>(item: T): T => (
        movesWord && item.target.bookId === bookId && item.target.kind === 'word' && item.target.id === priorWord
          ? { ...item, target: { ...item.target, id: nextWord } } : item
      )
      const paused = movesWord && previous.paused ? { ...previous.paused, items: previous.paused.items.map(updateTarget) } : previous.paused
      return {
        ...previous, books: previous.books.map((candidate) => candidate.id === bookId ? { ...candidate, entries } : candidate),
        events: movesWord ? previous.events.map(updateTarget) : previous.events,
        session: previous.session && movesWord ? { ...previous.session, items: previous.session.items.map(updateTarget) } : previous.session,
        ...(paused ? { paused } : {}),
      }
    }, '编辑前')
    setEditing(null)
    notify('词条已保存')
  }

  function handleImport(title: string, entries: Entry[], destination: string) {
    const current = stateRef.current!
    const target = current.books.find(({ id }) => id === destination)
    if (target) {
      const { book, added } = appendImport(target, entries)
      persist((prior) => ({ ...prior, books: prior.books.map((candidate) => candidate.id === target.id ? book : candidate) }))
      window.location.hash = bookUrl(book).slice(1)
      notify(added ? `已加入 ${added} 条词书记录` : '这些记录已在词书中')
    } else {
      const book = makeBook(title, entries)
      persist((prior) => ({ ...prior, books: [...prior.books, book] }))
      window.location.hash = bookUrl(book).slice(1)
      notify(`已保存 ${entries.length} 条词书记录`)
    }
  }

  async function deleteBook(book: Book) {
    const previous = stateRef.current
    if (!previous) return
    const next = {
      ...previous, books: previous.books.filter(({ id }) => id !== book.id),
      events: previous.events.filter((event) => event.target.bookId !== book.id),
      session: previous.session?.items.some((item) => item.target.bookId === book.id) ? null : previous.session,
    }
    if (next.paused?.items.some((item) => item.target.bookId === book.id)) delete next.paused
    await restore({
      ...next,
    }, '删除前', previous)
  }

  function install(book: Book) {
    const existing = stateRef.current?.books.find(b => b.id === collegeId)
    if (!existing) {
      persist(prior => addCollegeBook(prior, book))
      notify('已加入我的词书，可直接开始学习')
    }
    window.location.hash = bookUrl(book).slice(1)
  }

  const selectedNav = path.startsWith('/books/') ? '/books' : path === '/study' ? '/books' : path
  let content
  if (data) {
    const installed = data.books.some(book => book.id === collegeId)
    const parked = data.paused && data.paused.position < data.paused.items.length ? data.paused : undefined
    const resumeCards = [data.session, parked].find(session => session?.mode === 'cards' && session.position < session.items.length)
    if (path === '/') content = <Dashboard data={data} install={install} resumeCards={resumeCards ? () => start(resumeCards) : undefined}/>
    else if (path === '/books') content = <Library data={data} install={install}/>
    else if (path === '/import') content = <ImportPage books={data.books} commit={handleImport} install={install}/>
    else if (path === '/study') content = <Study data={data} start={start} move={move} rate={rate} pick={pick} annotate={annotate}
      setPad={touchpad => persist(prior => ({ ...prior, settings: { ...prior.settings, touchpad } }))}
      undo={() => persist(undoRating)} edit={edit} setMask={(mask) => persist((prior) => ({ ...prior, settings: { ...prior.settings, mask } }))}
      toggleExtra={(sessionId, senseId) => persist((prior) => {
        const session = prior.session
        if (!session || session.id !== sessionId) return prior
        const extra = session.extraSenseIds ?? []
        return { ...prior, session: { ...session, extraSenseIds: extra.includes(senseId) ? extra.filter((id) => id !== senseId) : [...extra, senseId] } }
      })}/>
    else if (path === '/review') content = <ReviewPage data={data} start={start}/>
    else if (path === '/settings') content = <SettingsPage data={data} update={(settings) => persist((prior) => ({ ...prior, settings }))} restore={restore} deleteBook={deleteBook}/>
    else {
      const book = data.books.find((candidate) => bookUrl(candidate).slice(1) === path)
      content = book ? <BookPage key={book.id} book={book} edit={edit} start={start}
        resume={data.session?.scope?.bookId===book.id && data.session.position < data.session.items.length ? data.session : undefined}
        paused={parked && (parked.scope?.bookId ?? parked.items[0]?.target.bookId) === book.id ? parked : undefined}/>
        : !installed && path === '/books/' + collegeId ? <College install={install}/>
        : <div className="panel"><Empty title="找不到这个页面" text="词书可能已被移除。" action={<a href="#/" className="button primary">回到主页</a>}/></div>
    }
  }
  const atTable = path === '/study' && data?.session?.mode === 'cards' && data.session.position < data.session.items.length
  const inReader=path==='/study' && data?.session?.mode==='book' && data.session.position<data.session.items.length
  return <div className={atTable ? 'app at-table' : inReader ? 'app in-reader' : 'app'}>
    <a className="skip-link" href="#main-content" onClick={(event) => {
      event.preventDefault()
      document.getElementById('main-content')?.focus()
    }}>跳到内容</a>
    <aside className="sidebar">
      <a href="#/" className="brand"><span className="brand-mark"><BookOpen size={22}/></span><span><strong>词页</strong><small>我的词汇书</small></span></a>
      <nav aria-label="主导航" className="desktop-nav">
        {navigation.map(({ key, label, icon: Icon }) => <a key={key} href={`#${key}`} className={selectedNav === key ? 'active' : ''} aria-current={selectedNav === key ? 'page' : undefined}><Icon size={20}/>{label}</a>)}
      </nav>
      <div className="sidebar-bottom"><span className="local-icon"><HardDrive size={17}/></span><span><strong>本地词库</strong><small>保存在此浏览器</small></span></div>
    </aside>
    <div className="workspace">
      <header className="topbar"><div className="topbar-inner">
        <a className="mobile-brand brand" href="#/"><span className="brand-mark"><BookOpen size={20}/></span><strong>词页</strong></a>
        <span className="top-location">{path === '/study' ? '学习' : path === '/import' ? '导入' : navigation.find(({ key }) => key === selectedNav)?.label ?? '词页'}</span>
        <div className="top-tools"><button className="guide-help" onClick={()=>setGuide(true)} aria-label="新手教程"><CircleHelp size={17}/>新手教程</button>
          <a className="button top-import" href="#/import"><Plus size={17}/> 导入词书</a></div>
      </div></header>
      <main className="content" id="main-content" tabIndex={-1}>
        {error && <p className="global-error" role="alert"><AlertCircle size={19}/>{error}</p>}
        {content ?? (error ? <button className="button secondary" onClick={() => window.location.reload()}>重新加载</button> : <p className="loading" role="status">正在打开词书…</p>)}
      </main>
      <footer className="content-footer"><span>词页 v0.8</span><a href="#/settings">备份与同步</a></footer>
    </div>
    <nav aria-label="移动端导航" className="mobile-nav">{navigation.map(({ key, mobile, icon: Icon }) => <a key={key} href={`#${key}`}
      className={selectedNav === key ? 'active' : ''} aria-current={selectedNav === key ? 'page' : undefined}><Icon size={21}/><span>{mobile}</span></a>)}</nav>
    {guide && <Guide close={()=>{remember('welcome','seen');setGuide(false)}}/>}
    {editing && <EntryEditor entry={editing.entry} save={(entry) => saveEntry(editing.bookId, entry)} close={() => setEditing(null)}/>}
    {toast && <div className="toast" role="status"><Check size={17}/>{toast}</div>}
  </div>
}

createRoot(document.getElementById('root')!).render(<App/>)

if (import.meta.env.PROD && location.protocol !== 'file:' && 'serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(new URL('./sw.js', document.baseURI)).catch(() => {
      // Some browsers deny installability; the online application remains usable.
    })
  }, { once: true })
}
