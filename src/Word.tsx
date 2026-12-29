import { useLayoutEffect, useRef } from 'react'
import { fitWordWidth } from './wordFit.ts'

// Measure the rendered face, including the actual font and space left by the audio button.
// No character-count estimate: e.g. "minimum" and "widened" need different widths.
export function Word({ text, as: Tag = 'h2', className = '', min = 17 }:
  { text: string; as?: 'h2' | 'h3' | 'strong'; className?: string; min?: number }) {
  const ink = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const node = ink.current!
    const box = node.parentElement!
    const row = box.parentElement!
    let active = true
    let frame = 0
    let rowWidth = 0
    const measure = () => Math.max(node.offsetWidth, node.scrollWidth, box.scrollWidth)
    const overflows = () => box.scrollWidth > box.clientWidth + 1
    const fit = () => {
      if (!active) return
      frame = 0
      node.style.fontSize = ''
      node.style.whiteSpace = 'nowrap'
      const limit = box.clientWidth
      const width = measure()
      if (width > limit && limit > 0) {
        const font = parseFloat(getComputedStyle(box).fontSize)
        const phrase = /\s/.test(text.trim())
        fitWordWidth({width,limit,font,min,phrase}, (size, wrap) => {
          node.style.whiteSpace = wrap ? 'normal' : 'nowrap'
          node.style.fontSize = size + 'px'
          return measure()
        })
      }
      rowWidth = row.clientWidth
      box.toggleAttribute('data-scroll', overflows())
    }
    fit()
    const schedule = () => {
      if (active && !frame) frame = requestAnimationFrame(fit)
    }
    // An audio control or a late font change can alter the space the word
    // needs without resizing the row. Ignore changes made by fit itself.
    const observer = new ResizeObserver(() => {
      if (row.clientWidth !== rowWidth || overflows() !== box.hasAttribute('data-scroll')) schedule()
    })
    observer.observe(row)
    observer.observe(box)
    observer.observe(node)
    if (document.fonts?.status === 'loading') document.fonts.ready.then(schedule)
    window.addEventListener('resize', schedule)
    return () => { active = false; observer.disconnect(); cancelAnimationFrame(frame); window.removeEventListener('resize', schedule) }
  }, [text, min, className])
  return <Tag className={'fit-word ' + className} lang="en" dir="auto"><span data-fit="" ref={ink}>{text}</span></Tag>
}

