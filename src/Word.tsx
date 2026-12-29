import { useLayoutEffect, useRef } from 'react'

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
    const fit = () => {
      if (!active) return
      node.style.fontSize = ''
      node.style.whiteSpace = 'nowrap'
      box.removeAttribute('data-scroll')
      const limit = box.clientWidth
      if (limit < 1) return
      const width = node.offsetWidth
      const font = parseFloat(getComputedStyle(box).fontSize)
      if (width <= limit + .25) return
      const single = Math.floor((limit - 1) / width * font * 10) / 10
      const phrase = /\s/.test(text.trim())
      if (phrase && single < Math.min(min + 1, font)) {
        node.style.whiteSpace = 'normal'
        node.style.fontSize = Math.min(font, Math.max(min + 1, Math.min(28, single * 1.95))) + 'px'
        const widest = box.scrollWidth
        if (widest > limit) node.style.fontSize = Math.max(13, Math.floor(parseFloat(node.style.fontSize) * (limit-1) / widest)) + 'px'
      } else node.style.fontSize = Math.max(Math.min(font, 13), single) + 'px'
      if (box.scrollWidth > limit + 1) box.setAttribute('data-scroll', '')
    }
    fit()
    // A width change can also change the row's height when a phrase wraps.
    // Defer that write until the browser finishes the current resize delivery.
    let frame = 0
    let last = -1
    const observer = new ResizeObserver(entries => {
      const next = entries[0].contentRect.width
      if (next === last) return
      last = next
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(fit)
    })
    observer.observe(row)
    document.fonts?.ready.then(fit)
    window.addEventListener('resize', fit)
    return () => { active = false; observer.disconnect(); cancelAnimationFrame(frame); window.removeEventListener('resize', fit) }
  }, [text, min, className])
  return <Tag className={'fit-word ' + className} lang="en" dir="auto"><span data-fit="" ref={ink}>{text}</span></Tag>
}

