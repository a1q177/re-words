import { useEffect } from 'react'
import { dayKey } from './learning.ts'
import { recall, remember } from './preferences.ts'

// Only foreground time in a live lesson counts. Stop after 90 seconds of inactivity.
export function readMinutes(now: Date) {
  return Math.floor((Number(recall('study-ms-'+dayKey(now))) || 0) / 60000)
}

// Retain a bounded set of recent sessions on this device, including pauses.
function sessionTimes(): [string,number][] {
  try {
    const rows = JSON.parse(recall('recent-study-times','[]'))
    return Array.isArray(rows) ? rows.filter(row=>Array.isArray(row) && typeof row[0]==='string' && Number.isFinite(row[1])) : []
  } catch { return [] }
}

export function readSessionTime(id:string) {
  return Math.round((sessionTimes().find(row=>row[0]===id)?.[1] ?? 0) / 1000)
}

export function useStudyTime(active: string | undefined) {
  useEffect(()=>{
    if (!active) return
    let last = Date.now()
    const id = active
    let interaction = document.hidden ? 0 : last
    function save() {
      const now = Date.now()
      // Cap by the inactivity window instead of dropping long timer gaps.
      const elapsed = Math.min(now,interaction+90000)-last
      if (elapsed>0) {
        const key = 'study-ms-'+dayKey(new Date(last))
        remember(key,String((Number(recall(key))||0)+elapsed))
        const rows=sessionTimes()
        const prior=rows.find(row=>row[0]===id)?.[1] ?? 0
        remember('recent-study-times',JSON.stringify([[id,prior+elapsed],...rows.filter(row=>row[0]!==id).slice(0,31)]))
      }
      last = now
    }
    function visible() {
      if (document.hidden) { save(); interaction=0 }
      else last=interaction=Date.now()
    }
    function touch() {
      const now=Date.now()
      // A flurry of key or wheel events should not serialize the history on every event.
      if (now>interaction+90000) save()
      interaction=now
    }
    const timer = window.setInterval(save,10000)
    const events = ['pointerdown','keydown','wheel']
    events.forEach(e=>window.addEventListener(e,touch,{passive:true}))
    document.addEventListener('visibilitychange',visible)
    window.addEventListener('pagehide',save)
    return ()=>{
      save()
      window.clearInterval(timer)
      events.forEach(e=>window.removeEventListener(e,touch))
      document.removeEventListener('visibilitychange',visible)
      window.removeEventListener('pagehide',save)
    }
  },[active])
}
