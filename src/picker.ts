// Geometry and quantisation for the optional bottom deck picker.
// Dragging is continuous; only releasing after an upward gesture commits a card.
export const PICK_UP_THRESHOLD = 56
export const PICK_FAN_RADIUS = 4

export const positiveMod = (value: number, modulo: number) => ((value % modulo) + modulo) % modulo

export function pickerKnobOffset(dx: number, maxOffset: number) {
  if (maxOffset <= 0) return 0
  const abs = Math.abs(dx)
  if (abs <= maxOffset) return dx
  const stretch = maxOffset * .16 * (1 - Math.exp(-(abs - maxOffset) / (maxOffset * .35)))
  return Math.sign(dx) * (maxOffset + stretch)
}

export function pickerMaxSteps(count: number) {
  return Math.max(0, Math.floor(count / 2))
}

/** Circular offset from the current card; +1 is the next card in the queue. */
export function pickerDelta(dx: number, maxOffset: number, maxSteps: number) {
  if (maxOffset <= 0 || maxSteps <= 0) return 0
  return Math.max(-maxSteps, Math.min(maxSteps, pickerKnobOffset(dx, maxOffset) / maxOffset * maxSteps))
}

export function pickerTarget(count: number, delta: number) {
  if (count <= 0) return 0
  return positiveMod(Math.round(delta), count)
}

/** A small window of candidates around the continuous circular position. */
export function pickerWindow(count: number, delta: number, radius = PICK_FAN_RADIUS) {
  if (count <= 0) return []
  const center = Math.round(delta)
  const fraction = delta - center
  const seen = new Map<number, number>()
  for (let k = -radius; k <= radius; k++) {
    const index = positiveMod(center + k, count)
    const rel = k - fraction
    const previous = seen.get(index)
    if (previous === undefined || Math.abs(rel) < Math.abs(previous) - 1e-9 ||
      (Math.abs(Math.abs(rel) - Math.abs(previous)) < 1e-9 && Math.sign(rel) === Math.sign(delta || 1))) seen.set(index, rel)
  }
  return [...seen.entries()].map(([index, rel]) => ({ index, rel })).sort((a, b) => a.index - b.index)
}

/** Ring rotation used when the picker changes which queued card is current. */
export function rotateToFront<T>(items: T[], offset: number): T[] {
  if (!items.length) return items
  const at = positiveMod(offset, items.length)
  if (!at) return items
  return [...items.slice(at), ...items.slice(0, at)]
}
