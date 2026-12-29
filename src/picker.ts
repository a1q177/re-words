// Geometry and velocity for the optional bottom deck picker. Horizontal
// displacement controls scrolling speed (a joystick), not absolute progress.
// Only releasing after an upward gesture commits a card.
export const PICK_UP_THRESHOLD = 56
export const PICK_FAN_RADIUS = 4
export const PICK_SPEED_DEAD_ZONE = 4
export const PICK_MAX_SPEED = 16 // cards per second at full horizontal travel
export const PICK_SPEED_CURVE = 1.4

export const positiveMod = (value: number, modulo: number) => ((value % modulo) + modulo) % modulo

export function pickerKnobOffset(dx: number, maxOffset: number) {
  if (maxOffset <= 0) return 0
  const abs = Math.abs(dx)
  if (abs <= maxOffset) return dx
  const stretch = maxOffset * .16 * (1 - Math.exp(-(abs - maxOffset) / (maxOffset * .35)))
  return Math.sign(dx) * (maxOffset + stretch)
}

/** Signed scroll velocity in cards/second. Distance from centre controls speed. */
export function pickerSpeed(dx: number, maxOffset: number, dy = 0) {
  // Hold the selected word still while the finger is raised to confirm it.
  if (dy <= -PICK_UP_THRESHOLD || maxOffset <= 0) return 0
  const usable = maxOffset - PICK_SPEED_DEAD_ZONE
  if (usable <= 0) return 0
  const offset = pickerKnobOffset(dx, maxOffset)
  const distance = Math.max(0, Math.abs(offset) - PICK_SPEED_DEAD_ZONE)
  const ratio = Math.min(1, distance / usable)
  if (!ratio) return 0
  return Math.sign(offset) * PICK_MAX_SPEED * ratio ** PICK_SPEED_CURVE
}

/** The nearest card, clamped at the two real ends (there is no wrap-around). */
export function pickerTarget(count: number, cursor: number) {
  if (count <= 0) return 0
  return Math.max(0, Math.min(count - 1, Math.round(cursor)))
}

/** Nearby candidates in the linear queue. At either end only the inward side exists. */
export function pickerWindow(count: number, cursor: number, radius = PICK_FAN_RADIUS) {
  if (count <= 0 || !Number.isFinite(cursor)) return []
  const low = Math.max(0, Math.ceil(cursor - radius))
  const high = Math.min(count - 1, Math.floor(cursor + radius))
  const window: { index: number; rel: number }[] = []
  for (let index = low; index <= high; index++) window.push({ index, rel: index - cursor })
  return window
}

/** Ring rotation used when the picker changes which queued card is current. */
export function rotateToFront<T>(items: T[], offset: number): T[] {
  if (!items.length) return items
  const at = positiveMod(offset, items.length)
  if (!at) return items
  return [...items.slice(at), ...items.slice(0, at)]
}
