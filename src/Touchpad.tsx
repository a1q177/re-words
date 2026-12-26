import { useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { Touchpad, TouchpadOff } from 'lucide-react'
import { createPortal } from 'react-dom'
import { Dialog } from './ui.tsx'
import { idleMs, Swipe, type PadMode } from './swipe.ts'

type Prefs = { mode: PadMode; change: (mode: PadMode) => void }
export type Pad = Prefs & { gesture: Swipe }

export function usePad(pad: Pad, swipe: (left: boolean) => void, preview?: (x: number) => void, dragging?: () => boolean) {
  const perform = useEffectEvent(swipe)
  const move = useEffectEvent((x: number) => preview?.(x))
  const busy = useEffectEvent(() => dragging?.())
  const { mode, gesture } = pad
  useLayoutEffect(() => {
    if (mode === 'off') return
    let timer = 0
    let pending: boolean | null = null
    const wheel = (e: WheelEvent) => {
      if (e.defaultPrevented || busy() || document.querySelector('dialog[open]') ||
          !(e.target instanceof Element) || !e.target.closest('.felt, .study-shell') ||
          e.target.closest('input,textarea,select,[contenteditable]')) return
      const step = gesture.push(e, performance.now(), mode)
      if (step.capture && e.cancelable) e.preventDefault()
      window.clearTimeout(timer)
      if (step.action) pending = step.action === 'left'
      if (pending === null && step.offset) move(step.offset)
      if (pending !== null || step.offset) {
        // Trackpad wheel events have no pointerup. The first pause in the stream
        // is treated as lifting the fingers: only then commit the pending swipe.
        timer = window.setTimeout(() => {
          const action = pending
          pending = null
          move(0)
          if (action !== null && !busy()) perform(action)
        }, idleMs)
      }
    }
    window.addEventListener('wheel', wheel, { passive: false })
    document.documentElement.classList.add('pad-enabled')
    return () => {
      window.removeEventListener('wheel', wheel)
      window.clearTimeout(timer)
      pending = null
      document.documentElement.classList.remove('pad-enabled')
      gesture.cancel()
    }
  }, [mode, gesture])
}

export function PadSettings({mode,change}: Prefs) {
  return <>
    <label className="setting-row"><span><strong>触控板双指横滑</strong>
      <small>词卡左滑不记得，右滑确定记得。书本左滑下一词，右滑上一词。</small></span>
      <input type="checkbox" role="switch" aria-label="触控板双指横滑" checked={mode !== 'off'}
        onChange={e => change(e.target.checked ? 'natural' : 'off')}/></label>
    {mode !== 'off' && <label className="setting-row"><span><strong>反转左右方向</strong>
      <small>如果卡片和手指移动方向相反，请切换这项。</small></span>
      <input type="checkbox" role="switch" aria-label="反转左右方向" checked={mode === 'reverse'}
        onChange={e => change(e.target.checked ? 'reverse' : 'natural')}/></label>}
  </>
}

function Practice({mode}: {mode: PadMode}) {
  const field = useRef<HTMLDivElement>(null)
  const [hint, setHint] = useState('在这里双指横滑试试')
  useLayoutEffect(() => {
    const el = field.current!
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.45) return
      if (e.cancelable) e.preventDefault()
      const left = (e.deltaX > 0) !== (mode === 'reverse')
      setHint(left ? '识别为左滑' : '识别为右滑')
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [mode])
  return <div className="pad-practice" ref={field}><Touchpad size={24}/><strong aria-live="polite">{hint}</strong><span>这里只试方向，不会评分或翻页。</span></div>
}

export function PadButton({pad}: {pad: Pad}) {
  const [open, setOpen] = useState(false)
  const Icon = pad.mode === 'off' ? TouchpadOff : Touchpad
  return <>
    <button className="pad-link" aria-label="触控板设置" onClick={() => setOpen(true)}><Icon size={17}/>{pad.mode === 'off' ? '触控板已关' : '双指横滑'}</button>
    {open && createPortal(<Dialog title="触控板设置" onClose={() => setOpen(false)}>
      <div className="dialog-body">
        {pad.mode !== 'off' && <Practice mode={pad.mode} key={pad.mode}/>}
        <PadSettings mode={pad.mode} change={pad.change}/>
        <p>单指点卡片翻面。翻面核对后，左滑表示记错，右滑表示答对但还需强化。选过「不记得」后，左右滑都能继续。</p>
      </div>
      <div className="dialog-actions"><button className="button primary" onClick={() => setOpen(false)}>完成</button></div>
    </Dialog>,document.body)}
  </>
}
