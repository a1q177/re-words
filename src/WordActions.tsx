import { createContext, useContext } from 'react'
import { Bookmark } from 'lucide-react'
import type { Entry } from './model.ts'

export const OpenLookup = createContext<(word:string)=>void>(()=>{})
export const ToggleStar = createContext<(bookId:string,entry:Entry)=>void>(()=>{})

export function StarButton({bookId,entry,disabled}:{bookId:string; entry:Entry; disabled?:boolean}) {
  const toggle = useContext(ToggleStar)
  const active = !!entry.mark?.star
  const label = active ? '从生词本移除' : '加入生词本'
  return <button type="button" className="icon-button word-star" onClick={()=>toggle(bookId,entry)}
    aria-label={label+' '+entry.word} title={label} disabled={disabled} aria-pressed={active}>
    <Bookmark size={17} fill={active?'currentColor':'none'}/>
  </button>
}

export function ExampleText({text}:{text:string}) {
  const open = useContext(OpenLookup)
  return <>{text.split(/([a-zA-Z]+(?:['’-][a-zA-Z]+)*)/).map((part,i)=>i%2 ?
    <button type="button" key={i} className="lookup-token" title={'查词 '+part} onClick={()=>open(part)}>{part}</button> : part)}</>
}
