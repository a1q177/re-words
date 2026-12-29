import { GlassButton, GlassLink } from './GlassControls.tsx'
import { updateMark } from './marks.ts'
import { upgradeCet } from './cetResources.ts'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { AlertCircle, ChartNoAxesColumn, Check, CircleHelp, HardDrive, House, LibraryBig, Plus, RotateCcw, Settings2, Search } from 'lucide-react'
import { OpenLookup, ToggleStar } from './WordActions.tsx'
import { saveDefinition } from './searchBooks.ts'
import { Lookup } from './Lookup.tsx'
import { Guide } from './Guide.tsx'
import { remember } from './preferences.ts'
import { BookPage } from './BookPage.tsx'
import { Dashboard, Library, bookUrl } from './Dashboard.tsx'
import { EntryEditor } from './EntryEditor.tsx'
import { appendImport, makeBook } from './importer.ts'
import { activateSession, removeBook, sessionKey, sessionTimes, unfinishedSessions, continueAfterMiss, pickQueuedCard, rateCard, shuffleRemaining, undoRating, wordKey } from './model.ts'
import type { Book, Data, Entry, Plan, Rating, Session } from './model.ts'
import { ReviewPage } from './ReviewPage.tsx'
import { loadData, saveData } from './storage.ts'
import type { Guard } from './storage.ts'
import { installBook, builtinIds } from './pack.ts'
import { College } from './College.tsx'
import { Study } from './Study.tsx'
import { Empty } from './ui.tsx'
import './style.css'
import './deck.css'
import './sync.css'
import './edition.css'
import './cards-ux.css'
import './plan.css'
import './review.css'
import { initTheme } from './Appearance.tsx'
import './lookup.css'
import './appearance.css'
import './mobile.css'
import './card-themes.css'
import './viewport.ts'
import { Practice } from './Practice.tsx'
import './practice.css'
import './glass.css'
import { NavLens } from './NavLens.tsx'
import { GlassLight } from './GlassEffects.tsx'
import './glass-deck.css'
import './glass-shelf.css'
import './deck-phone.css'
import { dailyPlan, planFor } from './learning.ts'
import { useStudyTime } from './studyTime.ts'

function pageUnavailable() {
  return {default:()=> <section className="panel"><Empty title="页面暂时无法加载"
    text="请检查网络后重新加载。已保存的学习进度会保留。"
    action={<GlassButton className="button secondary" onClick={()=>window.location.reload()}>重新加载</GlassButton>}/></section>}
}
const Stats = lazy(()=>import('./Stats.tsx').then(m=>({default:m.Stats}),pageUnavailable))
const ImportPage = lazy(()=>import('./ImportPage.tsx').then(m=>({default:m.ImportPage}),pageUnavailable))
const SettingsPage = lazy(()=>import('./ReviewSettings.tsx').then(m=>({default:m.SettingsPage}),pageUnavailable))

const navigation = [
  { key: '/', label: '学习主页', mobile: '主页', icon: House },
  { key: '/books', label: '我的词书', mobile: '词书', icon: LibraryBig },
  { key: '/review', label: '复习', mobile: '复习', icon: RotateCcw },
  { key: '/stats', label: '学习统计', mobile: '统计', icon: ChartNoAxesColumn },
  { key: '/settings', label: '设置与备份', mobile: '设置', icon: Settings2 },
]
const getPath = () => window.location.hash.slice(1) || '/'

function App() {
  const [path, setPath] = useState(getPath)
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [lookup, setLookup] = useState<string>()
  const [guide, setGuide] = useState(false)
  const [editing, setEditing] = useState<{ bookId: string; entry: Entry } | null>(null)
  const stateRef = useRef<Data | null>(null)
  const writes = useRef<Promise<void>>(Promise.resolve())
  const toastTimer = useRef(0)
  const durable = useRef(true)
  const replacing = useRef(false)
  useStudyTime(path==='/study' && !!data?.session && data.session.position < data.session.items.length)

  useEffect(() => {
    let active = true
    loadData(message => { if (active) setError(message) }).then((value) => {
      if (active) {
        stateRef.current = value
        setData(value)
      }
    }).catch(() => { if (active) setError('无法读取浏览器中的词书库。请允许网站存储，然后重新加载。') })
    const change = () => { setGuide(false); setLookup(undefined); setPath(getPath()); window.scrollTo(0, 0) }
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
    if (previous.session !== next.session && next.session) {
      next.sessionUpdatedAt = new Date().toISOString()
      next.taskTimes = sessionTimes(previous)
      next.taskTimes[sessionKey(next.session)] = next.sessionUpdatedAt
    }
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
      let warning = ''
      if (reason !== '删除前') next = await upgradeCet(next, message => { warning = message })
      await saveData(next, expected, reason, !durable.current)
      durable.current = true
      setError(warning)
      accept(next)
      notify(reason === '删除前' ? '已删除词书' : reason === '合并前' ? '本机已合并学习记录' : '已恢复词书与学习进度')
    } catch (e) {
      if (e instanceof Error && e.message.includes('标签页')) throw e
      throw new Error('本机保存失败，原有记录已保留。请导出备份并检查浏览器存储空间。')
    } finally { replacing.current = false }
  }

  function start(session: Session) {
    const current = stateRef.current
    if (session.purpose === 'daily' && current && session.scope?.bookId === planFor(current).bookId) {
      const book = current.books.find(b=>b.id===session.scope?.bookId)
      if (book) {
        const task = dailyPlan(current,book,new Date())
        session = task.resume ?? task.newCards()
        if (!session.items.length) {
          notify('今天的新词已学完，可以在词书中自由练习')
          return
        }
      }
    }
    if (!session.items.length) {
      notify('当前范围没有可学习的词条，请调整筛选条件')
      return
    }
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

  function bookmark(book: Book, entry: Entry) {
    annotate(entry, { color:'', note:'', changed:'', ...entry.mark, star:!entry.mark?.star }, book)
  }

  function annotate(entry: Entry, mark: NonNullable<Entry['mark']>, source?: Book) {
    const bookId = source?.id ?? stateRef.current?.session?.scope?.bookId
    if (!bookId) return
    const changed = new Date().toISOString()
    persist(prior => {
      const current = source && !prior.books.some(b=>b.id===bookId) ? installBook(prior,source) : prior
      return { ...current, books:current.books.map(b=>b.id!==bookId ? b : {
        ...b, entries:b.entries.map(e=>e.id!==entry.id ? e : { ...e, mark:updateMark(e.mark,mark,changed) })
      }) }
    }, entry.mark?.note && entry.mark.note !== mark.note ? '编辑前' : undefined)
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
        ...(movesWord && previous.savedSessions && { savedSessions: previous.savedSessions.map(s=>({...s,items:s.items.map(updateTarget)})) }),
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
    await restore(removeBook(previous,book.id), '删除前', previous)
  }

  function install(book: Book) {
    if (!stateRef.current?.books.some(b=>b.id===book.id)) {
      persist(prior=>installBook(prior,book))
      notify('已加入我的词书')
    }
    window.location.hash = bookUrl(book).slice(1)
  }

  function savePlan(plan:Plan) {
    persist(prior=>({...prior,settings:{...prior.settings,plan}}))
    notify('已更新每日计划')
  }

  const selectedNav = path.startsWith('/stats/') ? '/stats' : path.startsWith('/books/') || path.startsWith('/practice') || path==='/import' || path==='/study' ? '/books' : path
  let content
  if (data) {
    if (path === '/') content = <Dashboard data={data} install={install} start={start} save={savePlan}/>
    else if (selectedNav === '/stats') content = <Stats key={path} data={data} start={start} initial={data.books.find(b=>path==='/stats/'+encodeURIComponent(b.id))?.id ?? ''}/>
    else if (path === '/books') content = <Library data={data} install={install}/>
    else if (path === '/practice' || path.startsWith('/practice/')) content = <Practice data={data} start={start} initial={path.split('/')[2] ?? ''}/>
    else if (path === '/import') content = <ImportPage books={data.books} commit={handleImport} install={install}/>
    else if (path === '/study') content = <Study data={data} start={start} shuffle={()=>persist(shuffleRemaining)} move={move} rate={rate} pick={pick} annotate={annotate}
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
      const offered = builtinIds.find(id=>path==='/books/'+id)
      content = book ? <BookPage key={book.id} book={book} mnemonics={data.settings.mnemonics} edit={edit} start={start}
        sessions={unfinishedSessions(data).filter(s=>s.scope?.bookId===book.id)}
        setCover={cover=>persist(prior=>({...prior,books:prior.books.map(b=>b.id===book.id?{...b,cover}:b)}),'编辑前')}
        planned={planFor(data).bookId===book.id}
        plan={()=>{ if(planFor(data).bookId!==book.id)savePlan({...planFor(data),bookId:book.id});window.location.hash='/' }}/>
        : offered ? <College install={install} only={offered}/>
        : <div className="panel"><Empty title="找不到这个页面" text="词书可能已被移除。" action={<GlassLink href="#/" className="button primary">回到主页</GlassLink>}/></div>
    }
  }
  const atTable = path === '/study' && data?.session?.mode === 'cards' && data.session.purpose !== 'spelling' && data.session.purpose !== 'dictation' && data.session.position < data.session.items.length
  const inReader=path==='/study' && data?.session?.mode==='book' && data.session.position<data.session.items.length
  const showNavigation = !atTable && !inReader
  return <div className={atTable ? 'app at-table' : inReader ? 'app in-reader' : 'app'}>
    <GlassLight/>
    <a className="skip-link" href="#main-content" onClick={(event) => {
      event.preventDefault()
      document.getElementById('main-content')?.focus()
    }}>跳到内容</a>
    <aside className="sidebar">
      <a href="#/" className="brand"><img className="brand-mark" src="./mark.svg" alt=""/><span><strong>词页</strong><small>我的词汇书</small></span></a>
      <nav aria-label="主导航" className="desktop-nav">
        {showNavigation && <NavLens active={selectedNav}/>}
        {navigation.map(({ key, label, icon: Icon }) => <a key={key} href={`#${key}`} className={selectedNav === key ? 'active' : ''} aria-current={selectedNav === key ? 'page' : undefined}><Icon size={20}/>{label}</a>)}
      </nav>
      <div className="sidebar-bottom"><span className="local-icon"><HardDrive size={17}/></span><span><strong>本地词库</strong><small>保存在此浏览器</small></span></div>
    </aside>
    <div className="workspace">
      <header className="topbar" data-page={path}><div className="topbar-inner">
        <a className="mobile-brand brand" href="#/"><img className="brand-mark" src="./mark.svg" alt=""/><strong>词页</strong></a>
        <span className="top-location">{path.startsWith('/practice') ? '专项练习' : path === '/study' ? '学习' : path === '/import' ? '导入' : navigation.find(({ key }) => key === selectedNav)?.label ?? '词页'}</span>
        <div className="top-tools">
          {path !== '/' && <GlassButton className="guide-help lookup-trigger" disabled={!data} onClick={()=>setLookup('')}><Search size={17}/>全站查词</GlassButton>}
          <GlassButton className="guide-help" onClick={()=>setGuide(true)} aria-label="新手教程"><CircleHelp size={17}/>新手教程</GlassButton>
          <GlassLink className="button top-import" href="#/import"><Plus size={17}/> 导入词书</GlassLink></div>
      </div></header>
      <main key={path} className="content" id="main-content" tabIndex={-1}>
        {error && <p className="global-error" role="alert"><AlertCircle size={19}/>{error}</p>}
        <ToggleStar value={(id,entry)=>{
          const book=data?.books.find(b=>b.id===id)
          if(book) bookmark(book,entry)
        }}><OpenLookup value={setLookup}><Suspense fallback={<p className="loading" role="status">正在打开页面…</p>}>{content ?? (error ? <GlassButton className="button secondary" onClick={() => window.location.reload()}>重新加载</GlassButton> : <p className="loading" role="status">正在打开词书…</p>)}</Suspense></OpenLookup></ToggleStar>
      </main>
      <footer className="content-footer"><span>词页 v1.6</span><a href="#/settings">备份与同步</a></footer>
    </div>
    <nav aria-label="移动端导航" className="mobile-nav">
      {showNavigation && <NavLens mobile active={selectedNav}/>}
      {navigation.map(({ key, mobile, icon: Icon }) => <a key={key} href={`#${key}`}
      className={selectedNav === key ? 'active' : ''} aria-current={selectedNav === key ? 'page' : undefined}><Icon size={21}/><span>{mobile}</span></a>)}</nav>
    {lookup!==undefined && data && <Lookup save={(query,defs)=>persist(prior=>({...prior,books:saveDefinition(prior.books,query,defs)}))} bookmark={bookmark} initial={lookup} books={data.books} mnemonics={data.settings.mnemonics} close={()=>setLookup(undefined)}/>}
    {guide && <Guide lookup={data ? setLookup : undefined} close={()=>{remember('welcome','seen');setGuide(false)}}/>}
    {editing && <EntryEditor entry={editing.entry} save={(entry) => saveEntry(editing.bookId, entry)} close={() => setEditing(null)}/>}
    {toast && <div className="toast" role="status"><Check size={17}/>{toast}</div>}
  </div>
}

initTheme()
createRoot(document.getElementById('root')!).render(<App/>)

if (import.meta.env.PROD && location.protocol !== 'file:' && 'serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(new URL('./sw.js', document.baseURI)).catch(() => {
      // Some browsers deny installability; the online application remains usable.
    })
  }, { once: true })
}
