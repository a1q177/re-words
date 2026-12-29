import { Children, isValidElement, type ReactNode } from 'react'
import { matchRanges } from '@ui-sdk/core/text-match'

export type Choice = {value:string; text:string; disabled:boolean; searchText?:string; group?:string}
type OptionProps = {
  children?:ReactNode
  label?:string
  value?:string|number
  disabled?:boolean
  'data-search'?:string
}

export const matchChoice=(text:string,query:string)=>query.trim()?matchRanges(text,query,'contains'):[]

// Keep a single source of options for the glass and native pickers. An
// option without a value takes its label, but an explicit "" means "all".
export function selectOptions(children:ReactNode) {
  const groups=new Map<string|undefined,Choice[]>()
  const byValue=new Map<string,Choice>()
  function visit(nodes:ReactNode,group?:string,disabled=false) {
    Children.forEach(nodes,node=>{
      if(!isValidElement<OptionProps>(node))return
      const {type,props}=node
      if(type==='optgroup')visit(props.children,props.label,!!props.disabled)
      if(type!=='option')return
      const text=Children.toArray(props.children).join('')
      const value=String(props.value??text)
      const option={value,text,group,disabled:disabled||!!props.disabled,searchText:props['data-search']}
      if(!groups.has(group))groups.set(group,[])
      groups.get(group)!.push(option)
      byValue.set(value,option)
    })
  }
  visit(children)

  // Database keys and zero-based page indices are separate from visible
  // search terms. A chapter may opt into matching a short code as well.
  function filter(item:{value:string},typed:string) {
    const option=byValue.get(item.value)
    if(!option)return false
    return !typed.trim() || matchChoice(option.searchText??option.text,typed).length>0 ||
      matchChoice(option.group??'',typed).length>0
  }
  return {groups,byValue,filter}
}
