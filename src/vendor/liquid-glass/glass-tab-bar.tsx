// Liquid Glass UI's GlassTabBar renderer, adapted to the native navigation
// links. NavLens handles taps, cancellation, and the system back gesture.
// The shader, motion, two pictures and stretch use the reference settings.
import { useEffect, useRef, type RefObject } from 'react'
import { drawAround, drawDom } from './dom-snapshot'
import { getGlassEngine, rgbCss, settled, surfaceColorOf, type GlassView, type Rgb } from './engine'
import { GlassLayer, stretchGlass, type GlassOptics } from './glass-layer'
import { paintOptions } from './glass-lens'
import { faceOf } from './glass-surface'
import { TAB_BAR, createTabBarMotion, type TabBarFrame, type TabBarSize } from './glass-tab-bar-motion'

export type TabBarGesture = {
  press(e: PointerEvent): boolean
  move(e: PointerEvent): void
  release(choose: boolean): void
}
type Props = {
  active: string
  palette: string
  pillRef: RefObject<HTMLSpanElement | null>
  gesture: RefObject<TabBarGesture | null>
}

const OPTICS: GlassOptics = { pointerLight: false }
/** This much of a button's light under a press: the bar is long, and at the whole of it the row turns grey on a dark page. */
const FLASH = 0.25
/** The lens is shaded as Tabs' lens is when it is open (GlassLens): this share of the shader's first lens. */
const SHADE = (80 * 1.35) / 120

/** The pill reaches this far past its tab at each side (px). */
const PILL_OVER = 4
/** The bar's canvas keeps room for this much stretch. */
const STRETCH = 0.18
/** The page is pictured this far round the lens's canvas (px): what a pulled bar comes over. */
const ROOM = 40
/** The lens's canvas past the bar: at its sides, above it, and below it for its shadow (px). */
const PAD = { x: 32, top: 20, bottom: 44 }
/** From here on the lens covers what is under it, and the tabs read as unchosen around it. */
const COVERS = 0.25
/** Runs the lens and the bar's stretch on the host (the tab list). */
export function MobileGlass({active, palette, pillRef, gesture}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sync = useRef<(() => void) | null>(null)
  useEffect(() => {
    const pill = pillRef.current
    const host = pill?.parentElement
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    const engine = getGlassEngine()
    if (!host || !pill || !canvas || !ctx || !engine) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')

    const tabs = () => [...host.querySelectorAll<HTMLElement>(':scope > a')]
    const chosen = () => tabs().findIndex((el) => el.getAttribute('aria-current') === 'page')
    const measure = (): TabBarSize => ({
      w: host.offsetWidth,
      h: host.offsetHeight,
      slots: tabs().map((el) => ({ x: el.offsetLeft + el.offsetWidth / 2, w: el.offsetWidth + 2 * PILL_OVER, off: el.matches(':disabled, [aria-disabled="true"]') })),
    })
    let size = measure()
    const motion = createTabBarMotion(size, Math.max(0, chosen()))
    let now: TabBarFrame | null = null
    let stopDriving: (() => void) | null = null
    let lost = false

    // What the lens shows: the page behind the bar and the tabs, each pictured once a press.
    const page = { canvas: document.createElement('canvas'), stale: true }
    /** (`shown`: they have been handed to the engine since they were taken.) */
    const labels = { canvas: document.createElement('canvas'), stale: true, shown: false }
    let surface: Rgb = [1, 1, 1]
    let pillColor = ''
    const dprNow = () => Math.min(window.devicePixelRatio || 1, 2)
    const fit = (c: HTMLCanvasElement, w: number, h: number) => {
      const dpr = dprNow()
      c.width = Math.max(1, Math.round(w * dpr))
      c.height = Math.max(1, Math.round(h * dpr))
      const x = c.getContext('2d')!
      x.setTransform(dpr, 0, 0, dpr, 0, 0)
      return x
    }
    /** Where the bar rests in the window, its pull left out. */
    const restAt = () => {
      const r = host.getBoundingClientRect()
      return { left: r.left + r.width / 2 - (now?.bar.x ?? 0) - size.w / 2, top: r.top + r.height / 2 - (now?.bar.y ?? 0) - size.h / 2 }
    }
    const takePage = () => {
      page.stale = false
      const s = engine.resolveColor(surfaceColorOf(host.parentElement))
      surface = [s[0], s[1], s[2]]
      const x = PAD.x + ROOM
      const y = PAD.bottom + ROOM
      const at = restAt()
      const pc = fit(page.canvas, size.w + 2 * x, size.h + 2 * y)
      pc.fillStyle = rgbCss(surface)
      pc.fillRect(0, 0, size.w + 2 * x, size.h + 2 * y)
      drawDom(pc, document.body, {
        origin: { left: at.left - x, top: at.top - y },
        region: { left: at.left - x, top: at.top - y, right: at.left + size.w + x, bottom: at.top + size.h + y },
        skip: (el) => el === host || el.hasAttribute('data-glass-skip'),
        onStale: () => {
          page.stale = true
          again()
        },
      })
    }
    const takeLabels = () => {
      labels.stale = labels.shown = false
      const st = getComputedStyle(pill)
      const accent = st.color
      pillColor = st.backgroundColor
      const lc = fit(labels.canvas, size.w, size.h)
      // The tabs are read as they are laid out, not as the bar is stretched on this frame.
      const { translate, scale } = host.style
      host.style.translate = host.style.scale = ''
      paintOptions(lc, null, host, accent, () => accent, () => {
        labels.stale = true
        again()
      })
      host.style.translate = translate
      host.style.scale = scale
    }
    const again = () => {
      view.repaint = true
      engine.wake()
    }

    const clearPill = () => {
      for (const name of ['left', 'right', 'top', 'bottom', 'width', 'height', 'opacity']) pill.style.removeProperty(name)
    }
    const stop = () => {
      stopDriving?.()
      stopDriving = null
      now = null
      clearPill()
      host.style.translate = host.style.scale = ''
      delete host.dataset.glassMoving
      delete host.dataset.glassAnimating
      canvas.style.opacity = '0'
      stretchGlass(host, 1, 1, STRETCH)
      view.dirty = true
      engine.wake()
    }
    /** One frame of the motion, before any glass is measured or drawn. */
    const step = (dt: number) => {
      const f = motion.step(dt)
      if (!f.moving) {
        stop()
        return false
      }
      if (!now) host.dataset.glassAnimating = ''
      now = f
      const { bar, lens, up } = f
      host.style.translate = `${bar.x.toFixed(3)}px ${bar.y.toFixed(3)}px`
      host.style.scale = `${bar.sx.toFixed(5)} ${bar.sy.toFixed(5)}`
      stretchGlass(host, bar.sx, bar.sy, STRETCH)
      const h = pillHeight(f)
      pill.style.left = `${(lens.x - lens.w / 2).toFixed(2)}px`
      pill.style.right = 'auto'
      pill.style.top = `${((size.h - h) / 2).toFixed(2)}px`
      pill.style.bottom = 'auto'
      pill.style.width = `${lens.w.toFixed(2)}px`
      pill.style.height = `${h.toFixed(2)}px`
      pill.style.opacity = (1 - up).toFixed(3)
      canvas.style.opacity = Math.min(1, up / COVERS).toFixed(3)
      if (up >= COVERS) host.dataset.glassMoving = ''
      else delete host.dataset.glassMoving
      return true
    }
    const pillHeight = (f: TabBarFrame) => (size.h - 2 * PILL_OVER + f.lens.grow) * f.lens.sy
    const run = () => {
      stopDriving ??= engine.drive(step)
      engine.wake()
    }

    const view: GlassView = {
      canvas,
      ctx,
      dirty: false,
      visible: false,
      step: (_, still) => {
        if (still && now) {
          motion.release(false)
          motion.rest(Math.max(0, chosen()))
          stop()
        }
        return !!now
      },
      lens: () => {
        const f = now
        if (!f || f.up < 0.002 || size.h <= 2 * PILL_OVER || !size.w) return null
        const { bar, lens, up } = f
        const h = pillHeight(f)
        // Shaded as GlassLens is when open: designed for a lens 120 units tall over an option of 80.
        const unit = (size.h - 2 * PILL_OVER) / 80
        const width = size.w + 2 * PAD.x
        const height = size.h + PAD.top + PAD.bottom
        const at = restAt()
        return {
          left: -PAD.x,
          top: -PAD.top,
          width,
          height,
          unit,
          cx: PAD.x + lens.x,
          cy: PAD.top + size.h / 2,
          hx: lens.w / 2,
          hy: h / 2,
          radius: 999,
          bodyX: 0,
          face: faceOf('frosted', lens.w, h, host.dataset.glassTone === 'dark'),
          bevel: 62 * SHADE,
          shadow: 0.12,
          shadowSoftness: 34 * SHADE,
          shadowOffset: 22 * SHADE,
          cursorLight: true,
          pointerLight: true,
          strength: Math.max(up, 1e-4),
          color: surface,
          surface,
          edgeClear: 0,
          refraction: {
            paint: (back, front, kept) => {
              if (page.stale) takePage()
              if (labels.stale) takeLabels()
              back.translate(PAD.x, PAD.top)
              const { w, h: tall } = size
              // The page and the bar's glass are not stretched with the host: undone here, as on the bar's own canvas.
              back.save()
              back.translate(w / 2, tall / 2)
              back.scale(1 / bar.sx, 1 / bar.sy)
              back.translate(-w / 2, -tall / 2)
              back.drawImage(page.canvas, -bar.x - PAD.x - ROOM, -bar.y - PAD.bottom - ROOM, w + 2 * (PAD.x + ROOM), tall + 2 * (PAD.bottom + ROOM))
              const glass = host.querySelector<HTMLCanvasElement>(':scope > canvas')
              if (glass && glass !== canvas && glass.width > 1) back.drawImage(settled(glass), parseFloat(glass.style.left), parseFloat(glass.style.top), parseFloat(glass.style.width), parseFloat(glass.style.height))
              back.restore()
              if (up < 1) {
                back.globalAlpha = 1 - up
                back.fillStyle = pillColor
                back.beginPath()
                back.roundRect(lens.x - lens.w / 2, (tall - h) / 2, lens.w, h, Math.min(lens.w, h) / 2)
                back.fill()
                back.globalAlpha = 1
              }
              // The labels are bent by themselves: the lens magnifies them, and not the bar. They
              // stay where they are while it moves: painted once a press, and not once a frame.
              if (kept && labels.shown) return 'back'
              labels.shown = true
              front.translate(PAD.x, PAD.top)
              front.drawImage(labels.canvas, 0, 0, w, tall)
            },
            refract: 0,
            magnify: 0,
            dispersion: 0,
            tab: { lift: Math.max(up, 1e-4), size: f.size, zoom: 1 + TAB_BAR.magnify * f.size, dark: host.dataset.glassTone === 'dark' },
            blurCenter: 0,
            blurEdge: 0,
            frost: 0,
          },
          // What the lens's rim mirrors: the page around the bar.
          reflection: {
            height: size.h,
            paint: (around, reach) => {
              drawAround(around, document.body, { left: at.left - PAD.x, top: at.top - PAD.top, width, height }, reach, {
                skip: (el) => el === canvas || el.hasAttribute('data-glass-skip'),
                onStale: again,
              })
            },
          },
          screenX: at.left + bar.x + size.w / 2 + (lens.x - size.w / 2) * bar.sx,
          screenY: at.top + bar.y + size.h / 2,
        }
      },
      lost: () => {
        lost = true
        gesture.current = null
        motion.release(false)
        stop()
      },
    }

    sync.current = () => {
      const i = chosen()
      page.stale = true
      if (i < 0 || motion.held || i === motion.selected) return
      if (lost || reduced.matches || !view.visible || !host.offsetHeight) {
        motion.rest(i)
        if (now) stop()
        return
      }
      if (!now) {
        // Still until now: the bar may have changed size since it last moved.
        size = measure()
        motion.layout(size)
        motion.rest(motion.selected)
      }
      labels.stale = true
      motion.select(i)
      run()
    }

    let rest = { left: 0, top: 0 }
    const local = (e: PointerEvent) => ({ x: e.clientX - rest.left, y: e.clientY - rest.top })
    gesture.current = {
      press(e) {
        if (lost || reduced.matches || !view.visible) return false
        if (!now) {
          size = measure()
          motion.layout(size)
          motion.rest(Math.max(0, chosen()))
        }
        rest = restAt()
        page.stale = labels.stale = true
        if (!motion.press(local(e))) return false
        run()
        return true
      },
      move(e) {
        motion.move(local(e))
        run()
      },
      release(choose) {
        motion.release(choose)
        run()
      },
    }
    const onScroll = () => {
      if (!now) return
      page.stale = true
      again()
    }
    // An in-app route change can replace the page without moving the bar.
    const refresh = () => {
      page.stale = true
      host.dispatchEvent(new Event('glass-measure'))
    }
    const content = new ResizeObserver(refresh)
    content.observe(document.body)
    addEventListener('hashchange', refresh)
    addEventListener('scroll', onScroll, { passive: true, capture: true })
    const io = new IntersectionObserver((entries) => {
      // One call can carry several changes, oldest first: the last one is where the glass is now.
      view.visible = entries[entries.length - 1].isIntersecting
    })
    io.observe(host)
    const ro = new ResizeObserver(() => {
      if (host.offsetWidth === size.w && host.offsetHeight === size.h) return
      // The breakpoint can hide the bar a frame before it unmounts.
      if (!host.offsetWidth || host.offsetHeight <= 2 * PILL_OVER) {
        motion.release(false)
        if (now) stop()
        return
      }
      size = measure()
      motion.layout(size)
      page.stale = labels.stale = true
      if (!now) motion.rest(motion.selected)
    })
    ro.observe(host)
    engine.add(view)
    // (At rest the lens is not drawn, and says so itself: a press on another tab may come at any time.)
    engine.prepare(['tab', 'lit'])
    stretchGlass(host, 1, 1, STRETCH)

    return () => {
      gesture.current = sync.current = null
      stop()
      engine.remove(view)
      io.disconnect()
      ro.disconnect()
      content.disconnect()
      removeEventListener('hashchange', refresh)
      removeEventListener('scroll', onScroll, { capture: true })
    }
  }, [pillRef, gesture])

  useEffect(() => { sync.current?.() }, [active])

  return <>
    <GlassLayer key={palette} surface="hybrid" floating swell={false} flash={FLASH} except="dialog,.toast"
      slack={{ x: 40, y: 40, fixedWidth: true }} optics={OPTICS}/>
    <canvas ref={canvasRef} aria-hidden style={{ position: 'absolute', zIndex: 30, maxWidth: 'none', pointerEvents: 'none', width: 0, height: 0, opacity: 0 }}/>
  </>
}
