import { Suspense, useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, ChevronRight, Search, X } from 'lucide-react'
import { GlassLayer, lazyGlass } from './GlassControls.tsx'
import { useGlassPalette } from './GlassEffects.tsx'
import { lookupScroll } from './gesture.ts'
import { useLookupSources } from './Lookup.tsx'
import { searchBooks, type Hit } from './searchBooks.ts'
import type { Book } from './model.ts'

type Props = {path:string; books:Book[]; open:(query:string,hit?:Hit)=>void}
const LookupResultGlass=lazyGlass(()=>import('./LookupResultGlass.tsx').then(m=>m.LookupResultGlass))
const touchLayout=matchMedia('(max-width:1090px), (any-pointer:coarse)')

export function FloatingLookup({path,books,open}:Props) {
  const home=path==='/'
  const previous=useRef(path)
  const palette=useGlassPalette()
  const field=useRef<HTMLInputElement>(null)
  const trigger=useRef<HTMLButtonElement>(null)
  const root=useRef<HTMLDivElement>(null)
  const listId=useId()
  const [scrolled,setScrolled]=useState(false)
  const [editingAt,setEditingAt]=useState<number|null>(null)
  const active=editingAt!==null
  const [input,setInput]=useState('')
  const [index,setIndex]=useState(-1)
  const expanded=active || (home && !scrolled)
  const query=active?input.trim():''
  const deferred=useDeferredValue(query)
  const {sources,loading,failed}=useLookupSources(books,!!query)
  const matches=useMemo(()=>searchBooks(sources,deferred,true),[sources,deferred])
  const items=query===deferred?matches:[]
  const current=items[index]
  const pending=loading || query!==deferred

  useLayoutEffect(()=>{
    // Keep the same glass and input through navigation. Reset only the old
    // page's interaction, before the browser paints the new route.
    if(previous.current===path)return
    const alreadyRound=!active && (previous.current!=='/' || scrolled)
    previous.current=path
    field.current?.blur()
    setEditingAt(null)
    setInput('')
    setIndex(-1)
    setScrolled(false)
    const glass=field.current?.form
    const refresh=()=>glass?.dispatchEvent(new Event('glass-measure'))
    refresh()
    if(alreadyRound && !home && !matchMedia('(prefers-reduced-motion:reduce)').matches){
      const settle=root.current?.animate?.([
        {transform:'none'}, {transform:'scale(.9,1.04)',offset:.3},
        {transform:'scale(1.035,.985)',offset:.67}, {transform:'none'},
      ],{duration:420,easing:'ease-in-out'})
      // A transform doesn't trigger the resize observer. Sample again
      // once the incoming page is visible behind the stationary circle.
      if(settle)settle.onfinish=refresh
      return ()=>settle?.cancel()
    }
  },[path])

  useEffect(()=>{
    if(!home && !active)return
    function scroll() {
      const next=lookupScroll(window.scrollY,touchLayout.matches,scrolled,editingAt)
      if(home && next.scrolled!==scrolled)setScrolled(next.scrolled)
      if(next.dismiss) {
        field.current?.blur()
        setEditingAt(null)
      }
    }
    function outside(e:Event) {
      if(e.target instanceof Node && !root.current?.contains(e.target)){
        field.current?.blur()
        setEditingAt(null)
      }
    }
    scroll()
    window.addEventListener('scroll',scroll,{passive:true})
    if(active){
      document.addEventListener('pointerdown',outside,true)
      document.addEventListener('focusin',outside,true)
    }
    return ()=>{
      window.removeEventListener('scroll',scroll)
      document.removeEventListener('pointerdown',outside,true)
      document.removeEventListener('focusin',outside,true)
    }
  },[home,editingAt,scrolled])

  function focus() {
    setEditingAt(Math.max(0,window.scrollY))
    setIndex(-1)
    // Keep focus inside the original tap so mobile browsers open the keyboard.
    field.current?.focus({preventScroll:true})
  }
  function show(hit?:Hit) {
    setEditingAt(null)
    trigger.current?.focus({preventScroll:true})
    open(input.trim(),hit)
  }

  return <div className="lookup-dock" data-glass-skip="">
    <div className="quick-lookup" ref={root} data-state={active?'editing':expanded?'rest':'folded'}
      onKeyDown={e=>{
        if(e.key==='Escape' && !e.nativeEvent.isComposing && e.keyCode!==229){
          e.preventDefault()
          setEditingAt(null)
          trigger.current?.focus({preventScroll:true})
        }
      }}>
      <form className="lookup-glass" data-glass-host={palette?'search':undefined} role="search"
        onSubmit={e=>{e.preventDefault();show(current)}}>
        {palette && <Suspense fallback={null}>
          <GlassLayer key={palette} surface="liquid" tint={active ? .78 : expanded ? .54 : .47} blur={expanded?5:10}
            swell={false} flash={.28} slack={{x:64,y:104}} backdrop=".workspace" except="dialog,.toast,.lookup-results"/>
        </Suspense>}
        <input ref={field} type="search" role="combobox" aria-label="全站查词" aria-autocomplete="list"
          aria-expanded={!!query} aria-controls={query?listId:undefined}
          aria-activedescendant={current?listId+'-'+index:undefined}
          aria-hidden={!expanded} tabIndex={expanded?0:-1}
          placeholder="全站查词" autoComplete="off" autoCapitalize="none" spellCheck={false}
          maxLength={200} enterKeyHint="search" value={input}
          onFocus={()=>{setEditingAt(Math.max(0,window.scrollY));setIndex(-1)}}
          onChange={e=>{setInput(e.target.value);setIndex(-1)}}
          onKeyDown={e=>{
            if(e.nativeEvent.isComposing || e.keyCode===229)return
            if(items.length && (e.key==='ArrowDown'||e.key==='ArrowUp')){
              e.preventDefault()
              const next=e.key==='ArrowDown'?(index+1)%items.length:(index<=0?items.length:index)-1
              setIndex(next)
              document.getElementById(listId+'-'+next)?.scrollIntoView({block:'nearest'})
            }
          }}/>
        {expanded && input && <button type="button" className="lookup-clear" aria-label="清空查词"
          onClick={()=>{setInput('');focus()}}><X size={16}/></button>}
        <button type="button" className="lookup-lens" ref={trigger} aria-label="全站查词" title="全站查词"
          aria-expanded={expanded} aria-haspopup={active?'dialog':undefined}
          onClick={()=>{if(expanded && (active||input.trim()))show();else focus()}}>
          <Search size={21} strokeWidth={2.1}/>
        </button>
      </form>
      {query && <div className="lookup-results" data-glass-host={palette?'suggestions':undefined}
        onMouseDown={e=>e.preventDefault()}>
        {palette && <Suspense fallback={null}><LookupResultGlass key={palette}/></Suspense>}
        <div className="lookup-scroll">
          <div id={listId} role="listbox" aria-label="匹配词条">
            {items.map((hit,i)=><div key={hit.entry.word} id={listId+'-'+i} className="lookup-match" role="option"
              aria-selected={i===index} onClick={()=>show(hit)}>
              <span><b lang="en">{hit.entry.word}</b><small>{hit.meaning||hit.book.title}</small></span>
              <ChevronRight size={16}/>
            </div>)}
          </div>
          {!items.length && <p role="status">{pending?'正在查词…':failed.length?'部分词书未加载':'暂无匹配词条'}</p>}
          <button type="button" className="lookup-all" onClick={()=>show()}>
            {items.length || pending?'查看全部结果':'打开全站查词'}<ArrowUpRight size={16}/>
          </button>
        </div>
      </div>}
    </div>
  </div>
}
