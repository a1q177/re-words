import { NavLens } from './NavLens.tsx'
import { CardThemeButton } from './CardThemePicker.tsx'
import { readCardTheme, readSurface } from './cardThemes.ts'
import { useState } from 'react'
import { Check, Droplets, PanelsTopLeft, Monitor, Moon, Palette, Sun } from 'lucide-react'
import { option, remember } from './preferences.ts'
import { PhoneSettings } from './PhoneOptions.tsx'

const themes = ['sky','forest','sunset','lilac'] as const
const labels = ['晴空蓝','松林绿','暖杏橙','丁香紫']
const modes = ['system','light','dark'] as const
const modeLabels = ['跟随系统','浅色','深色']
const modeIcons = [Monitor,Sun,Moon]
const system = window.matchMedia('(prefers-color-scheme: dark)')
const root = document.documentElement

function applyTheme() {
  const dark = root.dataset.mode === 'system' ? system.matches : root.dataset.mode === 'dark'
  root.dataset.scheme = dark ? 'dark' : 'light'
  const meta = document.querySelector('meta[name="theme-color"]')
  meta?.setAttribute('content',getComputedStyle(root).getPropertyValue('--canvas').trim() || '#f7f8fc')
}

export function initTheme() {
  root.dataset.surface = readSurface()
  root.dataset.theme = option('theme', themes, 'sky')
  root.dataset.mode = option('mode', modes, 'system')
  applyTheme()
  system.addEventListener('change', applyTheme)
}

export function Appearance() {
  const [surface,setSurface]=useState(root.dataset.surface)
  const [cardTheme,setCardTheme] = useState(readCardTheme)
  const [theme,setTheme] = useState(root.dataset.theme)
  const [mode,setMode] = useState(root.dataset.mode)
  return <section className="panel appearance" id="appearance">
    <div className="section-head"><div><h2><Palette size={19}/>页面主题</h2>
      <p>页面配色、卡片主题与阅读纸张可以分别设置。</p></div></div>
    <div className="surface-options segmented" role="group" aria-label="网站外观"><NavLens active={surface}/>
      {(['glass','original'] as const).map(s=>
        <button key={s} type="button" aria-pressed={s===surface} onClick={()=>{
          root.dataset.surface=s
          remember('surface',s)
          setSurface(s)
          setCardTheme(readCardTheme())
          applyTheme()
        }}>{s==='glass'?<><Droplets size={17}/>液态玻璃</>:<><PanelsTopLeft size={17}/>原版</>}</button>)}
    </div>
    <div className="segmented appearance-mode" role="group" aria-label="显示模式"><NavLens active={mode}/>
      {modes.map((key,i)=>{
        const Icon = modeIcons[i]
        return <button key={key} aria-pressed={key===mode} onClick={()=>{
          setMode(key); root.dataset.mode=key; applyTheme(); remember('mode',key)
        }}><Icon size={16}/>{modeLabels[i]}</button>
      })}
    </div>
    <div className="theme-options">{themes.map((key,i)=>
      <button key={key} data-theme={key} aria-pressed={key===theme} onClick={()=>{
        setTheme(key); root.dataset.theme=key; applyTheme(); remember('theme',key)
      }}><span>{key===theme && <Check size={16}/>}</span>{labels[i]}</button>
    )}</div>
    <CardThemeButton place="settings" theme={cardTheme} change={setCardTheme}/>
    <PhoneSettings/>
  </section>
}
