import { GlassButton, GlassSwitch } from './GlassControls.tsx'
import { NavLens } from './NavLens.tsx'
import { useState } from 'react'
import { Check, Smartphone, Volume2 } from 'lucide-react'
import { defaults, readDeckOptions, saveDeckOptions, type DeckOptions } from './deckOptions.ts'
import { Dialog } from './ui.tsx'
import { swipeLabel } from './cardDeck.ts'

function Choices<T extends string>({ name, value, labels, change }:{
  name:string; value:T; labels:Record<T,string>; change:(v:T)=>void
}) {
  return <fieldset className="phone-choices">
    <legend>{name}</legend>
    <div className="segmented"><NavLens active={value}/>{(Object.keys(labels) as T[]).map(key=>
      <button type="button" key={key} aria-pressed={value===key} onClick={()=>change(key)}>{labels[key]}</button>)}
    </div>
  </fieldset>
}

export function PhoneOptions({ close, initial, apply }:{
  close:()=>void; initial?:DeckOptions; apply?:(v:DeckOptions)=>void
}) {
  const [draft,setDraft] = useState(initial ?? readDeckOptions)
  const change = <K extends keyof DeckOptions>(key:K) => (value:DeckOptions[K]) => setDraft({...draft,[key]:value})
  const reverse = draft.grading === 'reverse'
  return <Dialog title="手机与单手操作" onClose={close}>
    <div className="dialog-body phone-options">
      <div className="deck-sample" data-size={draft.cardSize} data-font={draft.cardFont} data-hand={draft.hand}>
        <div><Volume2 size={18}/><b lang="en">retain</b><small>记住，保留</small></div>
        <p><span>← {swipeLabel(true,false,reverse)}</span>正面滑动<span>{swipeLabel(false,false,reverse)} →</span></p>
      </div>
      <Choices name="惯用手" value={draft.hand} labels={{left:'左手',right:'右手'}} change={change('hand')}/>
      <label className="setting-row"><span><strong>单手布局</strong>
        <small>朗读键随惯用手移动。开启后，评分区和滑钮也会靠近这一侧。</small></span>
        <GlassSwitch aria-label="单手布局" checked={draft.reach==='single'}
          onChange={e=>change('reach')(e.target.checked?'single':'normal')}/></label>
      <Choices name="触屏滑动评分" value={draft.grading} labels={{normal:'右滑记得',reverse:'左滑记得'}} change={change('grading')}/>
      <p className="hint">翻面后{reverse?'左':'右'}滑为待强化，{reverse?'右':'左'}滑为记错了。阅读翻页、键盘和触控板方向保持不变。</p>
      <Choices name="评分灵敏度" value={draft.sensitivity} labels={{careful:'多滑一点',normal:'标准',quick:'轻滑即可'}} change={change('sensitivity')}/>
      <Choices name="卡片大小" value={draft.cardSize} labels={{small:'紧凑',normal:'标准',large:'宽大'}} change={change('cardSize')}/>
      <Choices name="卡片字号" value={draft.cardFont} labels={{small:'小',normal:'中',large:'大'}} change={change('cardFont')}/>
      <Choices name="底部操作区高度" value={draft.controls} labels={{low:'贴底',normal:'标准',high:'抬高'}} change={change('controls')}/>
      <p className="hint">手机竖屏下，卡片大小和操作区位置随可用空间调整。偏好保存在此浏览器。</p>
    </div>
    <div className="dialog-actions">
      <button className="text-link" onClick={()=>setDraft(defaults)}>恢复默认</button>
      <GlassButton className="button secondary" onClick={close}>取消</GlassButton>
      <GlassButton className="button primary" onClick={()=>{saveDeckOptions(draft);apply?.(draft);close()}}><Check size={16}/>保存</GlassButton>
    </div>
  </Dialog>
}

export function PhoneSettings() {
  const [open,setOpen] = useState(false)
  return <>
    <button className="phone-settings" onClick={()=>setOpen(true)}>
      <Smartphone size={20}/><span>手机与单手操作<small>惯用手、滑动、卡片和操作区</small></span>
      <span>调整</span>
    </button>
    {open && <PhoneOptions close={()=>setOpen(false)}/>}
  </>
}
