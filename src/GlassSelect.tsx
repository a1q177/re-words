// Liquid Glass UI's Select, adapted to the same options and optgroups as
// our native control. The popup and the trigger share one glass surface.
import { useMemo, useState, type CSSProperties } from 'react'
import { Check, ChevronDown, Search } from 'lucide-react'
import {
  Select, SelectContent, SelectEmpty, SelectGroup, SelectGroupLabel, SelectInput, SelectItem,
  SelectItemIndicator, SelectLabel, SelectList, SelectTrigger, SelectValue,
} from '@ui-sdk/react/select'
import { matchSegments } from '@ui-sdk/core/text-match'
import { matchChoice, selectOptions, type Choice } from './selectOptions.ts'
import { GlassPopupAnchor, GlassPopupSurface, useGlassPopup } from './vendor/liquid-glass/glass-popup'
import { useGlassPalette } from './GlassEffects.tsx'
import type { SelectProps } from './ui.tsx'
import './glass-select.css'

const styleAt=(i:number)=>({'--glass-i':i} as CSSProperties)

export default function GlassSelect({label,value,change,children,compact,bookPicker}:SelectProps) {
  const palette=useGlassPalette()
  const popup=useGlassPopup({matchWidth:true,tempo:'quick',surface:'hybrid'})
  const [query,setQuery]=useState('')
  const {groups,byValue,filter}=useMemo(()=>selectOptions(children),[children])
  const search=byValue.size>8
  let place=search?1:0
  function row(option:Choice) {
    const {value,text,disabled}=option
    const marks=matchChoice(text,query)
    return <SelectItem key={value} value={value} label={text} disabled={disabled}
      className="choice-row" style={styleAt(place++)}>
      <span>{marks.length?matchSegments(text,marks).map((part,i)=>
        part.match?<strong key={i}>{part.text}</strong>:part.text):text}</span>
      <SelectItemIndicator><Check size={16} strokeWidth={2.5}/></SelectItemIndicator>
    </SelectItem>
  }
  const list=<SelectList className="choice-list" onPointerDownCapture={event=>{
    // Preventing pointerdown to hold the search field's focus also cancels
    // WebKit's tap. Let touch scrolling and the subsequent click through.
    if(search && event.pointerType==='touch')event.stopPropagation()
  }}>
    {[...groups].map(([name,options])=>name?
      <SelectGroup key={name}>
        <SelectGroupLabel className="choice-group" data-glass-item="" style={styleAt(place)}>{name}</SelectGroupLabel>
        {options.map(row)}
      </SelectGroup>:options.map(row))}
  </SelectList>
  return <Select value={value} onValueChange={v=>{if(v!=null)change(v)}}
    {...(search?{filter,onQueryChange:setQuery}:{})}>
    <div className="control glass-choice">
      {!compact && <SelectLabel className="choice-label">{label}</SelectLabel>}
      <SelectTrigger className="choice-trigger" data-glass-host={palette?'select':undefined} data-book-picker={bookPicker||undefined}
        aria-label={label} title={byValue.get(value)?.text}>
        {palette && <GlassPopupAnchor popup={popup}/>}
        <SelectValue className="choice-value"/>
        <ChevronDown size={16}/>
      </SelectTrigger>
    </div>
    <SelectContent className="choice-panel" data-glass-popup="" data-glass-skip="" data-book-picker={bookPicker||undefined}
      data-glass-off={palette?undefined:''} sideOffset={12}>
      {palette && <GlassPopupSurface popup={popup}/>}
      {search ? <div data-glass-list="" className="choice-searchable">
        <div className="choice-find" data-glass-item="" style={styleAt(0)}>
          <Search size={16}/>
          <SelectInput aria-label={'搜索'+label} placeholder={'搜索'+label}
            autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}/>
        </div>
        {list}
        <SelectEmpty className="choice-empty">没有匹配项</SelectEmpty>
      </div> : list}
    </SelectContent>
  </Select>
}
