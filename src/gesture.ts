// Deliberate card gestures: a small dead zone, a rubber-band pull and a release
// threshold that needs either a longer pull or a quick, decisive flick.
export const DRAG_DEAD_ZONE = 12

// Keep the search bar folded through small reversals near the top. When the
// user opens it partway down a page, measure travel from that tap instead.
export function lookupScroll(scrollY:number, touch:boolean, scrolled:boolean, editingAt:number|null) {
  const y = Math.max(0, scrollY)
  const travel = touch ? 36 : 18
  return {
    scrolled: scrolled ? y > 6 : y >= travel,
    dismiss: editingAt !== null && Math.abs(y - editingAt) >= travel,
  }
}

// Reserve the system back gesture on both sides. A zoomed page must remain pannable.
export function swipeOriginAllowed(x: number, width: number, zoom = 1) {
  return zoom <= 1 && x >= 24 && x <= width - 24
}

export function isSwipeControl(target: EventTarget) {
  return target instanceof Element && !!target.closest('button,a,summary,details,input,textarea,select,.fit-word[data-scroll]')
}

// Once a gesture starts as scrolling, drifting sideways must not turn a page or grade a card.
export function scrollingVertically(dx: number, dy: number) {
  return Math.abs(dy) > DRAG_DEAD_ZONE && Math.abs(dy) >= Math.abs(dx)
}

export function resistedDrag(dx: number, limit: number) {
  const over = Math.max(0, Math.abs(dx) - DRAG_DEAD_ZONE)
  if (!over || limit <= 0) return 0
  return Math.sign(dx) * limit * (1 - Math.exp(-.65 * over / limit))
}

export type SwipeEdge = 'left' | 'right'

// A drag can retreat to its starting point to cancel. Crossing it must never
// change a pending rating into the opposite one.
export function inwardDrag(dx:number, edge?:SwipeEdge) {
  if(edge==='left')return Math.max(0,dx)
  if(edge==='right')return Math.min(0,dx)
  return dx
}

export function swipeDistance(width: number, sensitivity:'normal'|'quick'|'careful'='normal') {
  return Math.min(92, Math.max(68, width * .22)) * (sensitivity === 'quick' ? .75 : sensitivity === 'careful' ? 1.3 : 1)
}

export const PAGE_SWIPE_DISTANCE = 60
export function pageSwipe(dx:number,dy:number) {
  return Math.abs(dx)>=PAGE_SWIPE_DISTANCE && Math.abs(dx)>Math.abs(dy)*1.8
}

export function swipeCommit(dx: number, dy: number, width: number, elapsed: number, sensitivity:'normal'|'quick'|'careful'='normal') {
  const ax = Math.abs(dx), ay = Math.abs(dy)
  if (!ax || ax <= ay * 1.2) return false
  const distance = swipeDistance(width,sensitivity)
  const speed = ax / Math.max(1, elapsed)
  return ax >= distance || (ax >= distance * .62 && speed >= .45)
}
