import './card-themes.css'
import './glass-deck.css'
import { GlassButton } from './GlassControls.tsx'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, FlipHorizontal2, Palette } from 'lucide-react'
import { CardArt } from './CardArt.tsx'
import { useCardGlass } from './GlassEffects.tsx'
import { cardThemes, saveCardTheme, type CardTheme } from './cardThemes.ts'
import { Dialog } from './ui.tsx'

export function ThemeDialog({initial,close,apply}:{initial:CardTheme; close:()=>void; apply:(theme:CardTheme)=>void}) {
  const [draft,select] = useState(initial)
  const [back,flip] = useState(false)
  const glass=useCardGlass(draft)
  return <Dialog title="卡片主题" className="card-theme-dialog" onClose={close}>
    <div className="dialog-body">
      <button type="button" className="theme-stage" data-card-theme={draft} onClick={()=>flip(!back)}
        aria-label={back?'预览正面':'预览背面'}>
        {glass.lake}
        <span className="theme-stack">
          {glass.lens}
          <span className="theme-sample card-stock">
            <span className="sample-index">{back?'核对答案':'№ 001'}</span>
            {!back && <CardArt theme={draft}/>}
            <strong className="sample-word" lang="en">retain</strong>
            {back && <><span className="sample-ipa">/rɪˈteɪn/</span><b>v. 记住，保留</b></>}
          </span>
        </span>
        <span className="sample-flip"><FlipHorizontal2 size={14}/>{back?'看正面':'看背面'}</span>
      </button>
      <div className="theme-gallery" role="group" aria-label="选择卡片主题">
        {cardThemes.map(({id,name})=>
          <button type="button" key={id} data-card-theme={id} aria-pressed={id===draft} onClick={()=>select(id)}>
            <span className="theme-thumb card-stock" aria-hidden="true">
              {id==='minimal'?<strong>Aa</strong>:<CardArt theme={id}/>}
            </span>
            {id===draft && <span className="theme-tick"><Check size={12} strokeWidth={3}/></span>}
            {name}
          </button>
        )}
      </div>
      <p className="theme-tip">记忆卡片和阅读卡片共用此样式，仅保存在本机。</p>
    </div>
    <div className="dialog-actions">
      <GlassButton type="button" className="button secondary" onClick={close}>取消</GlassButton>
      <GlassButton type="button" className="button primary" onClick={()=>{saveCardTheme(draft);apply(draft);close()}}>应用主题</GlassButton>
    </div>
  </Dialog>
}

export function CardThemeButton({theme,change,place,disabled}:{
  theme:CardTheme; change:(theme:CardTheme)=>void; place:'review'|'browse'|'settings'; disabled?:boolean
}) {
  const [open,setOpen] = useState(false)
  const name=cardThemes.find(t=>t.id===theme)!.name
  const Trigger=place==='review'?GlassButton:'button'
  return <>
    <Trigger type="button" material={place==='review'?'tinted':undefined} aria-label="卡片主题" aria-haspopup="dialog" title={'卡片主题 · '+name}
      className={place==='settings'?'phone-settings card-theme-setting':place==='browse'?'hand-toggle browse-theme':'deck-theme'}
      onClick={()=>setOpen(true)} disabled={disabled}>
      {place==='settings'?<>
        <span>卡片主题<small>{name} · 共 {cardThemes.length} 款</small></span>
        <span className="theme-thumb card-stock" data-card-theme={theme} aria-hidden="true">
          {theme==='minimal'?<strong>Aa</strong>:<CardArt theme={theme}/>}
        </span>
        更换
      </>:<><Palette size={place==='browse'?16:18}/><span>主题</span></>}
    </Trigger>
    {open && createPortal(<ThemeDialog initial={theme} apply={change} close={()=>setOpen(false)}/>,document.body)}
  </>
}
