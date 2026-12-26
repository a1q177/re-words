// Deliberate card gestures: a small dead zone, a rubber-band pull and a release
// threshold that needs either a longer pull or a quick, decisive flick.
export const DRAG_DEAD_ZONE = 12

export function resistedDrag(dx: number, limit: number) {
  const over = Math.max(0, Math.abs(dx) - DRAG_DEAD_ZONE)
  if (!over || limit <= 0) return 0
  return Math.sign(dx) * limit * (1 - Math.exp(-.55 * over / limit))
}

export function swipeCommit(dx: number, dy: number, width: number, elapsed: number) {
  const ax = Math.abs(dx), ay = Math.abs(dy)
  if (!ax || ax <= ay * 1.45) return false
  const distance = Math.min(118, Math.max(88, width * .3))
  const speed = ax / Math.max(1, elapsed)
  return ax >= distance || (ax >= distance * .72 && speed >= .5)
}
