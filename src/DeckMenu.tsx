import { Ellipsis, type LucideIcon } from 'lucide-react'
import { lazy, Suspense, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode, type Ref } from 'react'
import { Dialog } from './ui.tsx'

const compact=matchMedia('(max-width:599px), (orientation:landscape) and (max-height:540px)')
function subscribe(update:()=>void) {
  compact.addEventListener('change',update)
  return ()=>compact.removeEventListener('change',update)
}

type Action = {label:string; icon:LucideIcon; run:()=>void; disabled?:boolean; title?:string}
export type DeckMenuProps = {
  disabled?:boolean; palette:string; title:string; subtitle:ReactNode; piles:string; hint:string; actions:Action[]
  trigger:Ref<HTMLButtonElement>; show:()=>void
}

export function DeckSummary({title,subtitle,piles}:DeckMenuProps) {
  return <div className="deck-summary" data-glass-item="">
    <strong>{title}</strong>
    <p>{subtitle}</p>
    <p>{piles}</p>
  </div>
}

export function DeckHelp({hint,actions}:DeckMenuProps) {
  return <div className="deck-help" data-glass-item="" style={{'--glass-i':actions.length+1} as CSSProperties}>
    <p>{hint}</p>
    <p>按住底部滑钮左右选牌，上滑后松手确认。</p>
  </div>
}

function NativeTrigger({trigger,disabled,show}:DeckMenuProps) {
  return <button ref={trigger} className="deck-more" type="button" aria-label="更多学习选项" aria-haspopup="dialog"
    disabled={disabled} onClick={show}><Ellipsis size={22}/></button>
}

// Keep an operable trigger during the first load or a failed offline update.
const GlassMenu=lazy(()=>import('./DeckMenuGlass.tsx').catch(()=>({default:NativeTrigger})))

export function DeckMenu({dialogOpen,...options}:Omit<DeckMenuProps,'trigger'|'show'>&{dialogOpen:boolean}) {
  const visible=useSyncExternalStore(subscribe,()=>compact.matches)
  const [open,setOpen]=useState(false)
  const trigger=useRef<HTMLButtonElement>(null)
  const restore=useRef(false)
  useLayoutEffect(()=>{
    if(restore.current&&!dialogOpen&&!open)trigger.current?.focus({preventScroll:true})
    restore.current=visible&&(dialogOpen||open)
  },[visible,dialogOpen,open])
  if(!visible&&!open)return null
  const props={...options,trigger,show:()=>setOpen(true)}
  const native=<NativeTrigger {...props}/>
  if(open)return <>
    {native}
    <Dialog title="学习选项" className="deck-tools-dialog" onClose={()=>setOpen(false)}>
      <div className="dialog-body deck-tools-list">
        <DeckSummary {...props}/>
        {options.actions.map(({label,icon:Icon,run,disabled,title})=>
          <button type="button" key={label} title={title} disabled={disabled} onClick={()=>{setOpen(false);run()}}>
            <Icon size={18}/>{label}
          </button>)}
        <DeckHelp {...props}/>
      </div>
    </Dialog>
  </>
  if(!('showPopover' in HTMLElement.prototype))return native
  return <Suspense fallback={native}><GlassMenu {...props}/></Suspense>
}
