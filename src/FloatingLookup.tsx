import { Suspense, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, ChevronRight, Search, X } from 'lucide-react'
import { GlassLayer, lazyGlass } from './GlassControls.tsx'
import { useGlassPalette } from './GlassEffects.tsx'
import { useLookupSources } from './Lookup.tsx'
import { searchBooks, type Hit } from './searchBooks.ts'
import type { Book } from './model.ts'

type Props = {home:boolean; books:Book[]; open:(query:string,hit?:Hit)=>void}
const LookupResultGlass=lazyGlass(()=>import('./LookupResultGlass.tsx').then(m=>m.LookupResultGlass))

export function FloatingLookup({home,books,open}:Props) {
  const palette=useGlassPalette()
  const field=useRef<HTMLInputElement>(null)
  const trigger=useRef<HTMLButtonElement>(null)
  const root=useRef<HTMLDivElement>(null)
  const listId=useId()
  const [scrolled,setScrolled]=useState(false)
  const [active,setActive]=useState(false)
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

  useEffect(()=>{
    // Leave a little travel between folding and unfolding to absorb bounce
    // at the top of a touch scroll. Scrolling the results never folds the bar.
    if(!home && !active)return
    const start=window.scrollY
    const foldAt=12
    function scroll() {
      const y=window.scrollY
      if(home && (y>=foldAt || y<=3))setScrolled(y>=foldAt)
      if(active && Math.abs(y-start)>=foldAt) {
        field.current?.blur()
        setActive(false)
      }
    }
    function outside(e:Event) {
      if(e.target instanceof Node && !root.current?.contains(e.target)){
        field.current?.blur()
        setActive(false)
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
  },[home,active])

  function focus() {
    setActive(true)
    setIndex(-1)
    // Keep focus inside the original tap so mobile browsers open the keyboard.
    field.current?.focus({preventScroll:true})
  }
  function show(hit?:Hit) {
    setActive(false)
    trigger.current?.focus({preventScroll:true})
    open(input.trim(),hit)
  }

  return <div className="lookup-dock" data-glass-skip="">
    <div className="quick-lookup" ref={root} data-state={active?'editing':expanded?'rest':'folded'}
      onKeyDown={e=>{
        if(e.key==='Escape' && !e.nativeEvent.isComposing && e.keyCode!==229){
          e.preventDefault()
          setActive(false)
          trigger.current?.focus({preventScroll:true})
        }
      }}>
      <form className="lookup-glass" data-glass-host={palette?'search':undefined} role="search"
        onSubmit={e=>{e.preventDefault();show(current)}}>
        {palette && <Suspense fallback={null}>
          <GlassLayer key={palette} surface="liquid" tint={active ? .78 : expanded ? .54 : .47} blur={expanded?5:10}
            swell={false} flash={.28} slack={{x:160,y:40}} except="dialog,.toast,.lookup-results"/>
        </Suspense>}
        <input ref={field} type="search" role="combobox" aria-label="全站查词" aria-autocomplete="list"
          aria-expanded={!!query} aria-controls={query?listId:undefined}
          aria-activedescendant={current?listId+'-'+index:undefined}
          aria-hidden={!expanded} tabIndex={expanded?0:-1}
          placeholder="全站查词" autoComplete="off" autoCapitalize="none" spellCheck={false}
          maxLength={200} enterKeyHint="search" value={input}
          onFocus={()=>{setActive(true);setIndex(-1)}}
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
