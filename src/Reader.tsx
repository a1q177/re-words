import { GlassButton, GlassLink } from './GlassControls.tsx'
import { NavLens } from './NavLens.tsx'
import { LookupButton } from './Lookup.tsx'
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, TouchEvent } from 'react'
import { ArrowLeft, Bookmark, BookOpen, ChartSpline, Check, ChevronLeft, ChevronRight, Eye, EyeOff,
  Layers, List, NotebookPen, Pencil, Rows3, Settings2, Shuffle, WalletCards } from 'lucide-react'
import { BrowseCards } from './BrowseCards.tsx'
import { isSwipeControl, pageSwipe, scrollingVertically, swipeOriginAllowed } from './gesture.ts'
import { SwipeEdges, useCardSwipe } from './CardSwipe.tsx'
import { CurveDialog } from './Curve.tsx'
import { resolveItem, wordKey } from './model.ts'
import type { Book, Data, Entry, Session, StudyItem } from './model.ts'
import { option, remember } from './preferences.ts'
import { prefetchPronunciations } from './audioCache.ts'
import { PadButton, usePad } from './Touchpad.tsx'
import type { Pad } from './Touchpad.tsx'
import { chapterLabel, Dialog, embeddedSpeech, Listen, SenseContent, type Handedness } from './ui.tsx'
import { Word } from './Word.tsx'

const layouts = ['精读', '词书', '速览', '卡片'] as const
const themes = ['米白', '纯白', '浅绿'] as const
const sizes = ['小', '中', '大', '特大'] as const
const masks = ['全显示', '遮中文', '遮英文'] as const
type Layout = typeof layouts[number]
type Mask = typeof masks[number]
type Mark = NonNullable<Entry['mark']>
const colors = [['','无'], ['gold','鹅黄'], ['mint','薄荷'], ['rose','浅粉']] as const
const blank: Mark = { star: false, color: '', note: '', changed: '' }

type Props = {
  data: Data; book: Book; session: Session; pad: Pad
  hand: Handedness; setHand: (hand: Handedness) => void
  jump: (index: number) => void; setMask: (hidden: boolean) => void
  toggleExtra: (id: string) => void; edit: (bookId: string, entry: Entry) => void
  annotate: (entry: Entry, mark: Mark) => void; openCards?: () => void
  shuffle: () => void
}

export function Reader({ data, book, session, jump, pad, setMask, toggleExtra, edit, annotate, openCards, hand, setHand, shuffle }: Props) {
  const [layout, setLayout] = useState(() => option('layout', layouts, '精读'))
  const [paper, setPaper] = useState(() => option('paper', themes, '米白'))
  const [size, setSize] = useState(() => option('size', sizes, '中'))
  const [english, setEnglish] = useState(() => option('mask-en', ['yes','no'] as const, 'no') === 'yes')
  const mask: Mask = data.settings.mask ? '遮中文' : english ? '遮英文' : '全显示'
  const [curve, setCurve] = useState<StudyItem>()
  const [marking, setMarking] = useState<Entry>()
  const [settings, setSettings] = useState(false)
  const [place, setPlace] = useState(false)
  const [reveal, setReveal] = useState<Set<string>>(new Set())
  const finger = useRef<{ x: number; y: number } | null>(null)
  const { position, items } = session
  const focus = layout === '精读'
  const single = focus || layout === '卡片'
  const perPage = single ? 1 : layout === '词书' ? 5 : 10
  const first = Math.floor(position / perPage) * perPage
  const end = Math.min(first + perPage, items.length)
  const current = items.slice(first, end)
  const previous = () => { if (first > 0) jump(first - perPage) }
  const next = () => jump(end)
  const page = (left: boolean) => left ? next() : previous()
  const edges=useCardSwipe({
    paper:true,
    blocked:()=>!!window.getSelection()?.toString(),
    finish:left=>{if(left!==null&&!window.getSelection()?.toString())page(left)},
  })
  usePad(pad, page)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || document.querySelector('dialog[open]')) return
      const el = event.target instanceof Element ? event.target : null
      if (el?.closest('input,select,textarea,[contenteditable]')) return
      if (event.key === 'Escape') { location.hash = '/'; return }
      if (el?.closest('summary,[role="slider"]')) return
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        page(event.key === 'ArrowRight')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  useEffect(() => { setReveal(new Set()) }, [position, layout, mask, session.pickSeq])
  useEffect(() => {
    if (embeddedSpeech() || navigator.onLine === false) return
    const ahead = items.slice(first, end).concat(items.slice(end, end + 3)).map(item => resolveItem(book, item).word)
    prefetchPronunciations(ahead)
  }, [book, items, first, end])
  function changeLayout(value: Layout) {
    setLayout(value)
    remember('layout', value)
    window.scrollTo(0, 0)
  }
  function changeMask(value: Mask) {
    const hideEnglish = value === '遮英文'
    setEnglish(hideEnglish)
    remember('mask-en', hideEnglish ? 'yes' : 'no')
    if (data.settings.mask !== (value === '遮中文')) setMask(value === '遮中文')
  }
  function uncover(id: string) {
    setReveal(old => new Set(old).add(id))
  }
  function touchStart(e: TouchEvent) {
    finger.current = null
    if (e.touches.length !== 1 || isSwipeControl(e.target)) return
    const point = e.touches[0]
    if (!swipeOriginAllowed(point.clientX, window.innerWidth, window.visualViewport?.scale)) return
    finger.current = { x: point.clientX, y: point.clientY }
  }
  function touchMove(e: TouchEvent) {
    const start = finger.current
    if (!start) return
    const point = e.touches[0]
    if (e.touches.length !== 1 || scrollingVertically(point.clientX - start.x, point.clientY - start.y)) finger.current = null
  }
  function touchEnd(e: TouchEvent) {
    const start = finger.current
    finger.current = null
    if (!start || e.touches.length || window.getSelection()?.toString()) return
    const dx = e.changedTouches[0].clientX - start.x
    const dy = e.changedTouches[0].clientY - start.y
    if (pageSwipe(dx,dy)) page(dx < 0)
  }
  const currentWord = curve && resolveItem(book, curve).word
  const paperClass = ['warm','white','sage'][themes.indexOf(paper)]
  const posLabel = single ? String(position+1) : (first+1)+'–'+end
  return <div className={'study-shell reader '+paperClass+' layout-'+layouts.indexOf(layout)}
    onTouchStartCapture={e=>{if(e.touches.length>1){finger.current=null;edges.cancel()}}}
    style={{ '--read-size': [15,17,20,23][sizes.indexOf(size)]+'px' } as CSSProperties}>
    <header className="reader-head">
      <div className="reader-top">
        <GlassLink href="#/" className="exit-reader" aria-label="退出学习" title="保留进度并回到主页"><ArrowLeft size={17}/>退出学习</GlassLink>
        <h1>{session.shuffled && '乱序 · '}{book.title}</h1>
        <GlassButton className="reader-switch" onClick={()=>setSettings(true)} title="阅读设置" aria-label="阅读设置"><Settings2 size={18}/><span>阅读设置</span></GlassButton>
        {openCards && <GlassButton className="reader-switch go-deck" material="tinted" onClick={openCards} aria-label="自测卡片"><WalletCards size={18}/>自测卡片</GlassButton>}
      </div>
      <div className="reader-tools">
        <div className="reader-tabs" role="group" aria-label="阅读方式"><NavLens active={layout}/>{layouts.map((name,i)=>{
          const Icon=[BookOpen,Rows3,List,Layers][i]
          return <button key={name} aria-pressed={layout===name} onClick={()=>changeLayout(name)}><Icon size={16}/>{name}</button>
        })}</div>
        {layout !== '卡片' && <div className="reader-tabs masks" role="group" aria-label="遮挡方式"><NavLens active={mask}/>{masks.map((m,i)=>
          <button key={m} aria-pressed={m===mask} onClick={()=>changeMask(m)}>{i===0?<Eye size={15}/>:<EyeOff size={15}/>}{m}</button>)}</div>}
      </div>
      <div className="read-progress" role="progressbar" aria-label="阅读位置" aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={position+1}>
        <i style={{ width: (position+1)/items.length*100+'%' }}/>
      </div>
    </header>
    {layout === '卡片' ? <BrowseCards key={session.pickSeq} data={data} book={book} session={session} jump={jump} edit={edit} hand={hand} setHand={setHand}/> :
    <section className="reading-paper" aria-label={layout+'模式'} onTouchStart={touchStart} onTouchMove={touchMove} onTouchEnd={touchEnd} onTouchCancel={()=>{finger.current=null}}>
      <div className="folio"><span>{session.scope?.unit || '全部章节'}{session.scope?.letter && ' · '+session.scope.letter}</span>
        <i/><span>{posLabel} / {items.length}</span></div>
      {current.map((item,i)=>{
        const { entries, word } = resolveItem(book, item)
        const entry = entries[0]
        if (!entry) return <p key={i}>词条已移除</p>
        const index = first + i
        const senses = entries.flatMap(owner=>owner.senses.filter(s=>s.origin==='book'||session.includeSupplements).map(sense=>({owner,sense})))
        const sounds = [...new Set(senses.map(({sense})=>sense.ipa).filter(Boolean))]
        const present = new Set(senses.map(({sense})=>sense.id))
        const more = focus ? book.entries.filter(e=>wordKey(e.word)===wordKey(word)).flatMap(owner=>
          owner.senses.filter(s=>!present.has(s.id)).map(sense=>({owner,sense}))) : []
        const hiddenWord = mask === '遮英文' && !reveal.has('en:'+entry.id)
        const hiddenMeaning = mask === '遮中文' && senses.some(({sense})=>!reveal.has('zh:'+sense.id))
        const mark = entry.mark ?? blank
        const head = <div className="reader-word">
          {hiddenWord ? <button className="ink-cover" onClick={()=>uncover('en:'+entry.id)}>显示英文</button>
            : <><Word key={size+layout} className={'big-word '+mark.color} text={word} min={focus?21:16}/><Listen text={word} label="朗读词头"/></>}
        </div>
        const bookmark = <button className="read-icon" aria-label={mark.star?'取消书签':'添加书签'} aria-pressed={mark.star}
          onClick={()=>annotate(entry,{...mark,star:!mark.star})}><Bookmark size={18} fill={mark.star?'currentColor':'none'}/></button>
        const detail = <button className="view-entry" onClick={()=>{ if(position!==index) jump(index); changeLayout('精读') }}>精读<ChevronRight size={14}/></button>
        if (layout === '速览') return <article className="quick-row" key={entry.id}>
          <div>{head}{!hiddenWord && sounds[0] && <p className="quick-ipa">/{sounds[0]}/</p>}</div>
          <div>{hiddenMeaning ? <button className="ink-cover" onClick={()=>setReveal(old=>new Set([...old,...senses.map(({sense})=>'zh:'+sense.id)]))}>显示释义</button>
            : senses.map(({sense})=><p key={sense.id}><em>{sense.pos}</em> {sense.zh || (!hiddenWord && sense.en) || '待补充'}</p>)}</div>
          <div>{bookmark}{detail}</div>
        </article>
        return <article className="print-entry" key={entry.id}>
          <div className="read-meta">
            <span>{String(index+1).padStart(3,'0')}　{chapterLabel(entry.chapter)}</span>
            <div>{!focus && detail}{focus && !hiddenWord && <LookupButton word={word}/>}{!hiddenWord && <button className="read-icon curve-open" onClick={()=>setCurve(item)} aria-label="记忆曲线"><ChartSpline size={17}/>记忆曲线</button>}
              <button className="read-icon" aria-label="高亮和批注" title="高亮和批注" onClick={()=>setMarking(entry)}><NotebookPen size={18}/></button>{bookmark}</div>
          </div>
          {head}
          {!hiddenWord && sounds.length === 1 && <p className="phonetic">/{sounds[0]}/</p>}
          {senses.map(({owner,sense},index)=>{
            const hidden = mask === '遮中文' && !reveal.has('zh:'+sense.id)
            return <section className="sense-section" key={sense.id}>
              <div className="sense-head"><div className="tags">
                <b className="sense-number">{index+1}</b>
                {sense.pos && <i>{sense.pos}</i>}
                {sense.origin==='supplement' && <span className="chip chip-muted">补充义项</span>}
                {!hiddenWord && sounds.length>1 && sense.ipa && <span className="sense-sound">/{sense.ipa}/</span>}
                {owner.flags.length>0 && <span className="chip chip-amber">待核对</span>}</div>
                <button className="read-icon" aria-label={'校对第'+(index+1)+'个义项'} onClick={()=>edit(book.id,owner)}><Pencil size={15}/></button></div>
              {hidden ? <button className="ink-cover" onClick={()=>uncover('zh:'+sense.id)}><Eye size={16}/>点击显示释义</button>
                : <h3>{sense.zh || (sense.en ? '英文释义' : '释义待补充')}</h3>}
              {!hiddenWord && <SenseContent sense={sense} preload={focus&&index===0} masked={hidden} mnemonics={data.settings.mnemonics}/>}
            </section>
          })}
          {!hiddenWord && !hiddenMeaning && mark.note && <button className={'margin-note '+mark.color} onClick={()=>setMarking(entry)}><NotebookPen size={16}/>{mark.note}</button>}
          {!hiddenWord && !hiddenMeaning && more.length>0 && <details className="other-senses"><summary>其他章节与补充释义（{more.length}）</summary>
            {more.map(({owner,sense})=><section key={sense.id} className="sense-section">
              <div className="sense-head"><span className="chip chip-muted">{sense.origin==='supplement'?'补充义项':chapterLabel(owner.chapter)}</span>
                <button className="icon-button" aria-label="编辑其他释义" onClick={()=>edit(book.id,owner)}><Pencil size={16}/></button></div>
              {sense.ipa && <p className="sense-sound">{sense.pos} /{sense.ipa}/</p>}
              <h3>{sense.zh||sense.en||'释义待补充'}</h3><SenseContent sense={sense} mnemonics={data.settings.mnemonics}/>
              {sense.examples.some(ex=>ex.en.trim()) ? <label className="check add-sense-check"><input type="checkbox" checked={session.extraSenseIds?.includes(sense.id)??false}
                onChange={()=>toggleExtra(sense.id)}/> 加入本轮卡片</label> : <p className="hint">补充英文例句后，可加入这一义项的卡片。</p>}
            </section>)}</details>}
        </article>
      })}
    </section>}
    {layout!=='卡片'&&<div className="paper-edges">
      <SwipeEdges handlers={edges.handlers} rightward={first?{label:single?'上一词':'上一页'}:undefined}
        leftward={{label:end===items.length?'完成阅读':single?'下一词':'下一页'}}/>
    </div>}
    <div className="read-bottom">
      <GlassButton className="page-turn" disabled={!first} onClick={previous}><ChevronLeft size={17}/>{single?'上一词':'上一页'}</GlassButton>
      <button className="reader-page" onClick={()=>setPlace(true)} aria-label="跳转到指定词条">{posLabel} / {items.length}</button>
      <GlassButton className="page-turn forward" material="tinted" onClick={next}>{end===items.length?'完成阅读':single?'下一词':'下一页'}<ChevronRight size={17}/></GlassButton>
    </div>
    <div className="desktop-shortcuts"><kbd>←</kbd><kbd>→</kbd> 翻页 <PadButton pad={pad}/></div>
    {curve && currentWord && <CurveDialog word={currentWord} target={curve.target} events={data.events} close={()=>setCurve(undefined)}/>}
    {settings && <Dialog title="阅读设置" onClose={()=>setSettings(false)}>
      <div className="dialog-body reader-settings">
        <GlassButton className="button secondary compact" disabled={items.length - position < 2}
          onClick={()=>{shuffle();setSettings(false);window.scrollTo(0,0)}}>
          <Shuffle size={16}/>{session.shuffled ? '重新打乱剩余词条' : '乱序背剩余词条'}
        </GlassButton>
        <h3>纸张</h3><div className="reader-tabs"><NavLens active={paper}/>{themes.map((v,i)=><button key={v} aria-pressed={v===paper}
          onClick={()=>{setPaper(v);remember('paper',v)}}><i className={'paper-dot tone-'+i}/>{v}</button>)}</div>
        <h3>文字大小</h3><div className="reader-tabs"><NavLens active={size}/>{sizes.map(v=><button key={v} aria-pressed={v===size}
          onClick={()=>{setSize(v);remember('size',v)}}>{v}</button>)}</div>
        <p className={'reader-preview '+paperClass} style={{fontSize:[15,17,20,23][sizes.indexOf(size)]}}>retain　记住，保留<br/>Reading helps us retain new words.</p>
        <p>「卡片」布局可直接左右滑动完整词卡，其余布局左右滑动或按方向键翻页。退出后，在主页的「继续学习」中选择阅读进度，即可回到当前词条。</p>
      </div><div className="dialog-actions"><GlassButton className="button primary" onClick={()=>setSettings(false)}>完成</GlassButton></div>
    </Dialog>}
    {place && <Dialog title="跳转到指定词条" onClose={()=>setPlace(false)}>
      <form onSubmit={event=>{event.preventDefault();const n=Number(new FormData(event.currentTarget).get('pos'))
        if(Number.isInteger(n) && n>=1 && n<=items.length){jump(n-1);setPlace(false)}}}>
        <div className="dialog-body"><label className="control"><span>词条序号（1 至 {items.length}）</span>
          <input name="pos" type="number" inputMode="numeric" defaultValue={position+1} min={1} max={items.length} required/></label></div>
        <div className="dialog-actions"><GlassButton className="button primary">跳转</GlassButton></div>
      </form></Dialog>}
    {marking && <MarkDialog entry={marking} save={mark=>{annotate(marking,mark);setMarking(undefined)}} close={()=>setMarking(undefined)}/>}
  </div>
}

function MarkDialog({entry, save, close}: {entry: Entry; save: (mark: Mark)=>void; close: ()=>void}) {
  const [mark, setMark] = useState(entry.mark ?? blank)
  return <Dialog title="高亮和批注" onClose={close}>
    <div className="dialog-body reader-settings">
      <Word className={'big-word '+mark.color} text={entry.word}/>
      <h3>词头高亮</h3>
      <div className="reader-tabs"><NavLens active={mark.color}/>{colors.map(([color,label])=><button key={color} aria-label={label} aria-pressed={mark.color===color}
        onClick={()=>setMark({...mark,color})}><i className={'paper-dot '+color}/>{label}</button>)}</div>
      <label className="control"><span>我的批注</span><textarea value={mark.note} maxLength={1000} rows={4}
        onChange={e=>setMark({...mark,note:e.target.value})} placeholder="写下自己的例句或联想…"/></label>
      <label className="check"><input type="checkbox" checked={mark.star} onChange={()=>setMark({...mark,star:!mark.star})}/> 加入书签</label>
    </div>
    <div className="dialog-actions"><GlassButton className="button secondary" onClick={close}>取消</GlassButton>
      <GlassButton className="button primary" onClick={()=>save({...mark,note:mark.note.trim()})}><Check size={17}/>保存批注</GlassButton></div>
  </Dialog>
}
