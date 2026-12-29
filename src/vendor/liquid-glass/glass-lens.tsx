// Liquid Glass UI's GlassLens, adapted for native links and toggle buttons.
// NavLens owns one shared highlight beside the options, so changing the
// selection never moves a DOM node into a focused button. MIT.
// When the selection changes the lens leaves the old highlight, swells into clear glass
// that bends and magnifies the options it passes, then settles into the flat highlight
// again. A label reads in the selected colour wherever the lens covers it and in its own
// colour everywhere else: the colour is cut to the lens's shape, it does not fade. (Under
// clear glass that holds only where the selected colour reads on the track at least as well
// as the label's own.) NavLens handles pointer capture and activation. The
// renderer holds a separate preview so the selected value stays unchanged
// while the glass slides from one option to the next.
import { useEffect, useRef, type RefObject } from 'react'
import type { GlassGesture } from '../../glassSelection.ts'

import { drawAround, drawDom, textBehind } from './dom-snapshot'
import { GlassStyles } from './glass-layer'
import { faceOf, useGlassSurface, type GlassSurface } from './glass-surface'
import { SPRINGS, clamp, getGlassEngine, lerp, rgbCss, settled, stepSpring, surfaceColorOf, type GlassView, type Rgb, type Spring } from './engine'

/** One option is designed 80 units tall; the optics are scaled to the slider's 120-unit lens. */
const OPTION_UNITS = 80
const OPTICS = (OPTION_UNITS * 1.35) / 120
/** The lens swells while it travels: width +12 %, height +35 %. */
const TRAVEL_W = 0.12
const TRAVEL_H = 0.35
// A sidebar follows a continuous centre, unlike the discrete tab targets.
const SIDEBAR_FOLLOW = { omega: 82, zeta: 1 }
const SIDEBAR_SETTLE = { omega: 21, zeta: .88 }
/** An option's centre and size; `r` = its corner radius in px, null for a pill. */
type Box = { x: number; y: number; w: number; h: number; r: number | null }

/** The corner radius of `el` in px (`rounded-lg`, `50%`) on a w × h box. */
function cornerOf(el: Element, w: number, h: number) {
  const v = getComputedStyle(el).borderTopLeftRadius
  return v.endsWith('%') ? (Math.min(w, h) * parseFloat(v)) / 100 : parseFloat(v) || 0
}

const svgCache = new WeakMap<Element, Map<string, HTMLImageElement>>()

function drawSvg(ctx: CanvasRenderingContext2D, el: SVGSVGElement, color: string, x: number, y: number, w: number, h: number, redraw: () => void) {
  let byColor = svgCache.get(el)
  if (!byColor) svgCache.set(el, (byColor = new Map()))
  let img = byColor.get(color)
  if (!img) {
    const clone = el.cloneNode(true) as SVGSVGElement
    clone.removeAttribute('class')
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    clone.setAttribute('width', String(w))
    clone.setAttribute('height', String(h))
    clone.style.color = color
    img = new Image()
    img.onload = redraw
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`
    byColor.set(color, img)
  }
  if (img.complete && img.naturalWidth) ctx.drawImage(img, x, y, w, h)
}

const visible = (c: string) => !!c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c) && !/\/\s*0\)$/.test(c)

/**
 * Paints the container into `back` (everything beneath the lens) and the labels into `front` in
 * the selected colour. `through` is the colour a label has beneath the clear lens. A layer that is
 * not shown is null. (GlassTabBar paints its tabs with it too.)
 */
export function paintOptions(
  back: CanvasRenderingContext2D | null,
  front: CanvasRenderingContext2D | null,
  root: HTMLElement,
  selectedColor: string,
  through: (own: string) => string,
  redraw: () => void,
) {
  const o = root.getBoundingClientRect()
  const range = document.createRange()
  /** The text as the page shows it (`uppercase` tabs). */
  const cased = (raw: string, how: string) => {
    if (how !== 'uppercase' && how !== 'lowercase') return raw
    let lang: string | undefined
    try {
      lang = Intl.getCanonicalLocales(document.documentElement.lang)[0]
    } catch {
      // Not a language tag: the default locale's rules apply.
    }
    return how === 'uppercase' ? raw.toLocaleUpperCase(lang) : raw.toLocaleLowerCase(lang)
  }
  const walk = (el: Element) => {
    if (el instanceof HTMLCanvasElement || el.hasAttribute('data-glass-highlight')) return
    const st = getComputedStyle(el)
    if (st.display === 'none' || st.visibility === 'hidden') return
    const r = el.getBoundingClientRect()
    const x = r.left - o.left
    const y = r.top - o.top
    if (el instanceof SVGSVGElement) {
      if (r.width < 1 || r.height < 1) return
      if (back) drawSvg(back, el, through(st.color), x, y, r.width, r.height, redraw)
      if (front) drawSvg(front, el, selectedColor, x, y, r.width, r.height, redraw)
      return
    }
    if (back && st.display !== 'contents' && r.width > 1 && r.height > 1) {
      // (Read on every frame of a lens that moves: a style is asked for only what it takes to know that nothing shows.)
      const fill = st.backgroundColor
      const bw = st.borderTopStyle === 'none' ? 0 : parseFloat(st.borderTopWidth) || 0
      const line = bw > 0 ? st.borderTopColor : ''
      const radius = visible(fill) || visible(line) ? Math.min(parseFloat(st.borderTopLeftRadius) || 0, r.width / 2, r.height / 2) : 0
      if (visible(fill)) {
        back.beginPath()
        back.roundRect(x, y, r.width, r.height, radius)
        back.fillStyle = fill
        back.fill()
      }
      if (visible(line)) {
        back.beginPath()
        back.roundRect(x + bw / 2, y + bw / 2, r.width - bw, r.height - bw, Math.max(0, radius - bw / 2))
        back.lineWidth = bw
        back.strokeStyle = line
        back.stroke()
      }
    }
    for (const n of el.childNodes) {
      if (n instanceof Element) walk(n)
      else if (n.nodeType === Node.TEXT_NODE && n.textContent?.trim()) {
        range.selectNodeContents(n)
        const m = range.getBoundingClientRect()
        if (m.width < 1) continue
        const text = cased(n.textContent.trim(), st.textTransform)
        for (const ctx of [back, front]) {
          if (!ctx) continue
          ctx.font = `${st.fontStyle} ${st.fontWeight} ${st.fontSize} ${st.fontFamily}`
          ctx.letterSpacing = st.letterSpacing === 'normal' ? '0px' : st.letterSpacing
          ctx.textAlign = 'left'
          ctx.textBaseline = 'alphabetic'
          const mt = ctx.measureText(text)
          ctx.fillStyle = ctx === back ? through(st.color) : selectedColor
          ctx.fillText(text, m.left - o.left, m.top - o.top + (m.height - mt.fontBoundingBoxAscent - mt.fontBoundingBoxDescent) / 2 + mt.fontBoundingBoxAscent)
        }
      }
    }
  }
  walk(root)
}

export type GlassLensProps = {
  palette: string
  /** The selected value (any change slides the lens). `null` = nothing selected. */
  value: string | number | null
  gesture: RefObject<GlassGesture | null>
  disabled?: boolean
  /** Which glass (see glass-surface.tsx). With `frosted` and `hybrid` the track is a GlassLayer of that surface; the `frosted` lens bends as GlassTabBar's does, the `hybrid` one is the kit's own clear lens. Default: the nearest GlassSurfaceProvider's, else `liquid`. */
  surface?: GlassSurface
}

export function GlassLens({ value, palette, gesture, disabled = false, surface: ownSurface }: GlassLensProps) {
  const glass = useGlassSurface(ownSurface)
  /** The track is glass of its own (a GlassLayer): the lens bends it and the page behind it. */
  const overGlass = glass !== 'liquid'
  /** The lens is frosted glass too. (On `hybrid` it is the kit's own clear lens.) */
  const frosted = glass === 'frosted'
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const syncRef = useRef<((slide: boolean) => void) | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const root = canvas?.parentElement
    const ctx = canvas?.getContext('2d')
    const engine = disabled ? null : getGlassEngine()
    if (!canvas || !root || !ctx || !engine) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')

    let target: Box | null = null
    let active = false
    const vertical = root.classList.contains('desktop-nav')
    let preview: Box | null = null
    let reportCenter: ((center: number) => void) | null = null
    let labelsDirty = true
    let lost = false
    let color: Rgb = [0, 0, 0]
    let surface: Rgb = [1, 1, 1]
    let selectedColor = 'white'
    /** The track the options sit on, as the clear lens shows it. */
    let track: Rgb = [1, 1, 1]
    const luminance = (c: readonly number[]) => {
      const [r, g, b] = c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    /** How well a colour reads on the track: its contrast with it, 1 to 21. */
    const reads = (css: string) => {
      const c = engine.resolveColor(css)
      const a = luminance([0, 1, 2].map((i) => lerp(track[i], c[i], c[3])))
      const b = luminance(track)
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    }
    // Beneath the clear lens a label takes the selected colour too, so the colour changes at the
    // lens's edge. Not where the label would be lost on the track: there it keeps its own.
    const through = (own: string) => {
      const minimum = vertical ? Math.min(4.5, reads(own)) : reads(own)
      return reads(selectedColor) >= minimum ? selectedColor : own
    }
    const mx: Spring = { x: 0, v: 0 }
    const my: Spring = { x: 0, v: 0 }
    const mw: Spring = { x: 0, v: 0 }
    const mh: Spring = { x: 0, v: 0 }
    /** Corner radius (px) of a rounded-rectangle lens; it travels with the size. */
    const mr: Spring = { x: 0, v: 0 }
    const press: Spring = { x: 0, v: 0 }
    const place = (b: Box) => {
      mx.x = b.x
      my.x = b.y
      mw.x = b.w
      mh.x = b.h
      mr.x = b.r ?? Math.min(b.w, b.h) / 2
      mx.v = my.v = mw.v = mh.v = mr.v = 0
    }
    const selected = () => root.querySelector<HTMLElement>('button[aria-pressed="true"], a[aria-current="page"]')
    const stop = () => {
      active = false
      press.x = press.v = 0
      preview = null
      reportCenter = null
      if (target) place(target)
      // (The page is pictured again when the lens next moves.)
      page.canvas.width = page.canvas.height = 0
      page.stale = true
      delete root.dataset.glassMoving
      delete root.dataset.glassTraveling
      view.dirty = true
    }
    let wasTraveling = false
    const start = () => {
      if (active || !target) return
      place(target)
      active = true
      page.stale = true
    }

    // A lens over a track of glass: the page behind the track, pictured once for each place the track is seen at.
    const page = { canvas: document.createElement('canvas'), key: '', stale: true }
    const again = () => {
      labelsDirty = true
      view.dirty = true
      engine.wake()
    }
    /** What lies under it: the page, the track's own glass over it, and the pill as far as the lens has not cleared. */
    const paintTrack = (back: CanvasRenderingContext2D, room: { x: number; top: number; bottom: number }, pill: Path2D, clearing: number) => {
      const r = root.getBoundingClientRect()
      const w = root.offsetWidth + 2 * room.x
      const h = root.offsetHeight + room.top + room.bottom
      const dpr = back.getTransform().a
      const at = { left: r.left - room.x, top: r.top - room.top }
      const key = `${Math.round(at.left)}:${Math.round(at.top)}:${w}:${h}:${dpr}`
      if (page.stale || page.key !== key) {
        page.stale = false
        page.key = key
        page.canvas.width = Math.round(w * dpr)
        page.canvas.height = Math.round(h * dpr)
        const pc = page.canvas.getContext('2d')!
        pc.setTransform(dpr, 0, 0, dpr, 0, 0)
        const under = engine.resolveColor(surfaceColorOf(root.parentElement))
        pc.fillStyle = rgbCss([under[0], under[1], under[2]])
        pc.fillRect(0, 0, w, h)
        drawDom(pc, document.body, {
          origin: at,
          region: { ...at, right: at.left + w, bottom: at.top + h },
          skip: (el) => el === root || el.hasAttribute('data-glass-skip'),
          onStale: () => {
            page.stale = true
            again()
          },
        })
      }
      back.drawImage(page.canvas, -room.x, -room.top, w, h)
      const glass = root.querySelector<HTMLCanvasElement>(':scope > canvas')
      if (glass && glass !== canvas && glass.width > 1) back.drawImage(settled(glass), parseFloat(glass.style.left), parseFloat(glass.style.top), parseFloat(glass.style.width), parseFloat(glass.style.height))
      const highlight = clearing < 1 && root.querySelector('[data-glass-highlight]')
      if (highlight) {
        back.globalAlpha = 1 - clearing
        back.fillStyle = getComputedStyle(highlight).backgroundColor
        back.fill(pill)
        back.globalAlpha = 1
      }
    }

    const view: GlassView = {
      canvas,
      ctx,
      dirty: false,
      visible: false,
      step: (dt, still) => {
        if (!active || !target) return false
        if (still) {
          stop()
          return false
        }
        const goal = preview ?? target
        const spring = preview ? SPRINGS.drag : SPRINGS.slide
        const a = stepSpring(mx, goal.x, spring, dt)
        const ySpring = reportCenter ? SIDEBAR_FOLLOW : vertical && !preview ? SIDEBAR_SETTLE : spring
        const b = stepSpring(my, goal.y, ySpring, dt)
        const c = stepSpring(mw, goal.w, spring, dt)
        const d = stepSpring(mh, goal.h, spring, dt)
        const f = goal.r !== null && stepSpring(mr, goal.r, spring, dt)
        // The lens stays clear until it is within 6 % of an option's size along its axis from its target.
        const traveling = !preview && Math.hypot(mx.x - goal.x, my.x - goal.y) > (vertical ? goal.h : goal.w) * 0.06
        if (wasTraveling && !traveling && !preview) engine.light(view, { brief: true })
        wasTraveling = traveling
        const open = !!preview || traveling
        if ('glassMoving' in root.dataset) root.toggleAttribute('data-glass-traveling', open)
        const e = stepSpring(press, open ? 1 : 0, SPRINGS.press, dt)
        const moving = a || b || c || d || e || f
        // The lens has landed, and stays for as long as its light does: handed back to the flat
        // highlight sooner, the rest of the light would go out in one frame.
        if (!moving && !preview && !engine.lit(view)) stop()
        return moving
      },
      lens: () => {
        if (!active || !target) return null
        const p = clamp(press.x, -0.12, 1.15)
        const pc = clamp(press.x)
        const frost = 1 - pc
        // Phone dialogs and the sidebar only have 14px to the scroll edge.
        const padX = 12
        // Room for the larger of the lens and its target: it may travel between sizes.
        const tall = Math.max(target.h, mh.x)
        const padTop = Math.round(tall * 0.3 + 6)
        const padBottom = Math.round(tall * 1.1 + 8)
        const box = root.getBoundingClientRect()
        // The optics follow the lens's own height, so they scale as it changes size.
        const unit = mh.x / OPTION_UNITS
        const swell = 1 + (vertical ? .25 : TRAVEL_H) * p
        const hx = (mw.x / 2) * (1 + TRAVEL_W * p)
        const hy = (mh.x / 2) * swell
        const bevel = lerp(OPTION_UNITS * 0.42, 62 * OPTICS, pc)
        const pill = target.r === null
        // The highlight's corners, growing with the glass; a pill stays a pill.
        const radius = pill ? 999 : Math.min(mr.x * swell, hx, hy)
        const paint = (back: CanvasRenderingContext2D, front: CanvasRenderingContext2D | null, kept?: boolean) => {
          // A held sidebar has stationary labels. Reuse their textures until
          // an icon loads, the palette changes or the drag ends.
          if (vertical && preview && !overGlass && kept && !labelsDirty) return false
          labelsDirty = false
          back.translate(padX, padTop)
          front?.translate(padX, padTop)
          if (overGlass) {
            const pillShape = new Path2D()
            pillShape.roundRect(mx.x - hx, my.x - hy, 2 * hx, 2 * hy, radius)
            paintTrack(back, { x: padX, top: padTop, bottom: padBottom }, pillShape, pc)
          }
          paintOptions(frosted ? null : back, front, root, selectedColor, through, again)
        }
        return {
          left: -padX,
          top: -padTop,
          width: root.offsetWidth + 2 * padX,
          height: root.offsetHeight + padTop + padBottom,
          unit,
          cx: padX + mx.x,
          cy: padTop + my.x,
          hx,
          hy,
          radius,
          bodyX: 0,
          // Shading deeper than a square corner would meet in diagonal seams: the bevel stays
          // within the corner, and the bend keeps the depth it has on a pill.
          bevel: pill ? bevel : Math.min(bevel, (radius / unit) * 1.2),
          band: pill ? undefined : bevel * 0.35,
          shadow: (vertical ? .085 : .12) * lerp(0.55, 1, pc),
          shadowSoftness: 34 * OPTICS * lerp(0.6, 1, pc),
          shadowOffset: (vertical ? 14 : 22) * OPTICS * lerp(0.5, 1, pc),
          strength: pc,
          color,
          surface,
          edgeClear: 0,
          face: frosted ? faceOf(glass, 2 * hx, 2 * hy, root.dataset.glassTone === 'dark') : undefined,
          refraction: {
            // (The bend is measured for a tab bar's lens, 78px tall.)
            tab: frosted ? { lift: Math.max(pc, 1e-4), size: Math.max(0, p), zoom: 1 + 0.16 * Math.max(0, p), dark: root.dataset.glassTone === 'dark', px: (2 * hy) / 78 } : undefined,
            // The clear lens bends the labels with the track, as it does over a plain one, and over glass it is clear from the start: no label rides on top of it.
            // The frosted lens bends them by themselves: it magnifies them, and not the track. It reads them about its own middle.
            paint: overGlass && !frosted ? (back) => paint(back, null) : paint,
            refract: lerp(6, vertical ? 28 : 37, pc) * OPTICS * lerp(0.06, 1, pc),
            magnify: (vertical ? .08 : .12) * pc,
            dispersion: 0.12 * pc,
            // (Over a track of glass the pill is painted under the lens as it clears, so the lens itself has no flat colour to clear from.)
            blurCenter: overGlass ? 0.35 * pc : lerp(vertical ? 0 : .35, 4, frost),
            blurEdge: overGlass ? 2.2 * pc : lerp(vertical ? 1.45 : 2.2, 4, frost),
            frost: overGlass ? 0 : frost,
          },
          cursorLight: true,
          pointerLight: true,
          // What the lens's rim mirrors while it travels (clear): the page around the options.
          reflection: {
            height: tall,
            paint: (around, reach) => {
              drawAround(around, document.body, { left: box.left - padX, top: box.top - padTop, width: root.offsetWidth + 2 * padX, height: root.offsetHeight + padTop + padBottom }, reach, {
                skip: (el) => el === canvas || el.hasAttribute('data-glass-skip'),
                onStale: () => {
                  view.dirty = true
                  engine.wake()
                },
              })
            },
          },
          screenX: box.left + mx.x,
          screenY: box.top + my.x,
        }
      },
      // The flat highlight hides only once the lens has drawn its first frame.
      drawn: () => {
        reportCenter?.(my.x)
        if (!active || 'glassMoving' in root.dataset) return
        root.dataset.glassMoving = ''
        root.dataset.glassTraveling = ''
      },
      lost: () => {
        lost = true
        gesture.current = null
        stop()
      },
    }

    const measure = (): Box | null => {
      const hl = root.querySelector<HTMLElement>('[data-glass-highlight]')
      const el = selected()
      if (!hl || !el) return null
      const a = root.getBoundingClientRect()
      const b = el.getBoundingClientRect()
      if (b.width < 2 || b.height < 2) return null
      const highlight = getComputedStyle(hl)
      // The links transition through their idle colours during travel, but
      // the highlight always carries the current palette's selected ink.
      selectedColor = highlight.color
      labelsDirty = true
      const c = engine.resolveColor(highlight.backgroundColor)
      color = [c[0], c[1], c[2]]
      const s = engine.resolveColor(surfaceColorOf(root.parentElement))
      surface = [s[0], s[1], s[2]]
      if (vertical) {
        // Composite the sidebar's translucent wash over the page. Treating it
        // as solid made the lens flash white on landing and hid dark-mode text.
        const mix = (base: readonly number[], top: readonly number[], alpha = top[3]): Rgb =>
          [lerp(base[0], top[0], alpha), lerp(base[1], top[1], alpha), lerp(base[2], top[2], alpha)]
        const page = engine.resolveColor(highlight.getPropertyValue('--page').trim())
        const tint = engine.resolveColor(highlight.getPropertyValue('--lens-fill').trim())
        const wash = mix(page, s)
        color = mix(mix(wash, c), tint)
        surface = mix(wash, color, .45)
      }
      const t = engine.resolveColor(getComputedStyle(root).backgroundColor)
      track = [lerp(surface[0], t[0], t[3]), lerp(surface[1], t[1], t[3]), lerp(surface[2], t[2], t[3])]
      const st = getComputedStyle(el)
      // The corners the highlight shows: its own, or its option's when the option clips it.
      let r = cornerOf(hl, b.width, b.height)
      if (st.overflowX !== 'visible' || st.overflowY !== 'visible') r = Math.max(r, cornerOf(el, b.width, b.height))
      const w = b.width
      const h = b.height
      return { x: b.left - a.left + w / 2, y: b.top - a.top + h / 2, w, h, r: r >= Math.min(w, h) / 2 - 0.5 ? null : r }
    }
    const sync = (slide: boolean) => {
      if (lost) return
      const old = target
      const next = measure()
      const same =
        !!next &&
        !!old &&
        Math.abs(next.x - old.x) < 0.5 &&
        Math.abs(next.y - old.y) < 0.5 &&
        Math.abs(next.w - old.w) < 0.5 &&
        Math.abs(next.h - old.h) < 0.5 &&
        next.r === old.r
      if (same) return
      if (!slide || !next || !old || !view.visible || reduced.matches) {
        target = next
        if (active && !preview) stop()
        return
      }
      start()
      target = next
      engine.wake()
    }
    syncRef.current = sync
    sync(false)

    // Read the exact box once per change of preview. No layout reads are
    // needed for the spring's intermediate frames, including wrapped tabs.
    let pending: HTMLElement | null = null
    const aim = (el: HTMLElement) => {
      if (pending === el || !target) return
      pending = el
      const a = root.getBoundingClientRect()
      const b = el.getBoundingClientRect()
      preview = { x: b.left - a.left + b.width / 2, y: b.top - a.top + b.height / 2, w: b.width, h: b.height, r: target.r }
      engine.wake()
    }
    gesture.current = {
      press(_event, item) {
        if (lost || !target || !view.visible || reduced.matches) return false
        labelsDirty = true
        start()
        aim(item)
        return true
      },
      move(_event, item) {
        aim(item)
      },
      followY(center, drawn) {
        if (!preview) return
        if (!reportCenter) drawn(my.x)
        preview.y = center
        reportCenter = drawn
        engine.wake()
      },
      release(choose, center) {
        // Set the landing point immediately, before hashchange updates the link.
        if (choose && target && center !== undefined) target.y = center
        if (reportCenter) my.v = 0
        reportCenter = null
        pending = null
        preview = null
        engine.wake()
      },
    }

    // Text behind the track gets in the way of the options' own: the container says so (`data-glass-over-text`), and its owner's CSS covers more there.
    let looked = ''
    let looking = 0
    const look = () => {
      if (!view.visible || overGlass) return
      const r = root.getBoundingClientRect()
      // (Carried along by the page it has the same page behind it.)
      const at = `${Math.round(r.left + scrollX)}:${Math.round(r.top + scrollY)}`
      if (at === looked) return
      looked = at
      root.toggleAttribute('data-glass-over-text', textBehind(root))
    }
    const onScroll = (e: Event) => {
      if (e.target instanceof Element) looked = ''
      clearTimeout(looking)
      looking = window.setTimeout(look, 120)
    }
    addEventListener('scroll', onScroll, { passive: true, capture: true })
    const io = new IntersectionObserver((entries) => {
      // One call can carry several changes, oldest first: the last one is where the glass is now.
      view.visible = entries[entries.length - 1].isIntersecting
      look()
    })
    io.observe(root)
    const ro = new ResizeObserver(() => {
      looked = ''
      look()
      if (!active) sync(false)
    })
    ro.observe(root)
    engine.add(view)
    // (At rest the lens is not drawn, and says so itself: a press on another tab may come at any time.)
    engine.prepare(frosted ? ['tab', 'lit'] : [])

    return () => {
      engine.remove(view)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      io.disconnect()
      clearTimeout(looking)
      removeEventListener('scroll', onScroll, { capture: true })
      root.removeAttribute('data-glass-over-text')
      ro.disconnect()
      gesture.current = null
      syncRef.current = null
      delete root.dataset.glassMoving
      delete root.dataset.glassTraveling
    }
  }, [disabled, gesture, glass])

  useEffect(() => {
    syncRef.current?.(true)
  }, [value, palette])

  return (
    <>
      <GlassStyles />
      <canvas
        ref={canvasRef}
        aria-hidden
        style={{ position: 'absolute', zIndex: 30, maxWidth: 'none', pointerEvents: 'none', width: 0, height: 0 }}
      />
    </>
  )
}

export default GlassLens
