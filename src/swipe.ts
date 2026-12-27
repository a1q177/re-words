export type PadMode = 'natural' | 'reverse' | 'off'
export type SwipeResult = { capture: boolean; offset: number; action?: 'left' | 'right' }
type Input = Pick<WheelEvent, 'deltaMode' | 'deltaX' | 'deltaY' | 'ctrlKey' | 'altKey' | 'metaKey' | 'shiftKey'>

export const idleMs = 200
const threshold = 96
const skip = { capture: false, offset: 0 }

// This object belongs to the study session, so moving to the next card cannot
// treat the momentum tail of a single swipe as a fresh rating.
export class Swipe {
  private last = -Infinity
  private x = 0
  private y = 0
  private lock: 'vertical' | 'done' | null = null

  cancel() {
    this.x = this.y = 0
    if (!this.lock) this.lock = 'done'
  }

  push(e: Input, now: number, mode: PadMode, blocked = false): SwipeResult {
    if (mode === 'off' || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) {
      this.last = now
      this.lock = 'vertical'
      return skip
    }
    if (now - this.last >= idleMs) {
      this.x = this.y = 0
      this.lock = null
    }
    this.last = now
    // A card animation can outlast idleMs. Keep observing the wheel stream
    // without allowing a gesture started during the animation to rate a card.
    if (blocked) this.cancel()
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? threshold : 1
    const dx = e.deltaX * unit * (mode === 'reverse' ? 1 : -1)
    const dy = Math.abs(e.deltaY * unit)
    const horizontal = Math.abs(dx) > dy * 1.45
    if (this.lock) return { capture: this.lock === 'done' && horizontal, offset: 0 }
    this.x += dx
    this.y += dy
    if (this.y >= 8 && Math.abs(this.x) < this.y * 1.45) {
      this.lock = 'vertical'
      return skip
    }
    if (!horizontal || Math.abs(this.x) <= this.y * 1.45) return skip
    if (Math.abs(this.x) < threshold) return { capture: true, offset: this.x * .85 }
    this.lock = 'done'
    return { capture: true, offset: 0, action: this.x > 0 ? 'right' : 'left' }
  }
}
