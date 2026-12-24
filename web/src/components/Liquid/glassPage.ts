import type { LiquidSurfaceId } from '../../data/DataProvider.tsx'
import { paintBackdrop } from './backdrop.ts'
import { GlassRenderer, material } from './glass.ts'

/* Real glass can only bend what is on its own canvas, not the page's HTML. So the canvas is the page's background: a painted
   backdrop with a piece of glass exactly under each floating part of the layout, and the HTML's sharp text on top. Pop-ups float
   over HTML, so they keep the browser's own blur. It draws only while something moves. */

/** What the canvas draws. tint is how much dark is in it, before the Glass setting. What floats is glass; its big pieces start from the original's
 *  clear glass, with a wider and stronger bend because they are so much larger. The sheets you read from are the quiet kind: thick, frosted,
 *  hardly bent. `over` pieces are controls on a sheet: a second layer, so they bend the sheet under them. */
const BEND = { edge: 44, reach: 110, split: 0.08, frost: 3 }
const SHEET = { edge: 26, reach: 34, split: 0, frost: 18, shadow: 0.14 }
const PARTS: { at: string; kind: string; tint: number; bend: object; over?: boolean }[] = [
  { at: '.lq-side', kind: 'clear', tint: 0.26, bend: BEND },
  { at: '.pn-c:not(.calendar, .emails) > .pn-pane, .lq-main > .pg > .pg-side', kind: 'clear', tint: 0.26, bend: BEND },
  { at: '.pn-c:is(.calendar, .emails) > .pn-pane, .lq-main > .pg > .pg-main', kind: 'panel', tint: 0.35, bend: SHEET },
  { at: '.lq-main .hd-r', kind: 'bar', tint: 0.28, bend: {} },
  { at: '.lq-page .cal-ctl > .seg, .lq-page .cal-nav > .cn', kind: 'bar', tint: 0.1, bend: { shadow: 0.2 }, over: true },
]
const LIGHT = { x: -0.42, y: -0.907 }

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

/** The page's springs, as in the original: stiffness and how much of the bounce is damped (1 = none). */
class Spring {
  v: number; to: number; s = 0; stiff: number; damp: number
  constructor(v: number, stiff: number, damp: number) { this.v = this.to = v; this.stiff = stiff; this.damp = damp }
  step(dt: number) { this.s += ((this.to - this.v) * this.stiff - this.s * 2 * this.damp * Math.sqrt(this.stiff)) * dt; this.v += this.s * dt }
  get still() { return Math.abs(this.to - this.v) < 0.002 && Math.abs(this.s) < 0.02 }
}
interface Piece { show: Spring; press: Spring; swell: Spring; width: number }

export interface GlassPage { set: (surface: LiquidSurfaceId, amount: number) => void; stop: () => void }

/** Throws when there is no WebGL. onLost: the graphics card took the canvas away. */
export function startGlass(canvas: HTMLCanvasElement, onLost: () => void): GlassPage {
  const R = new GlassRenderer(canvas) as unknown as {
    maxTexture: number; resize: (w: number, h: number, px: number) => void; upload: (src: HTMLCanvasElement, tex?: WebGLTexture | null) => WebGLTexture
    drawSprite: (tex: WebGLTexture, x: number, y: number, w: number, h: number) => void; frame: (f: object) => void; gl: WebGLRenderingContext
  }
  const root = document.documentElement, calm = matchMedia('(prefers-reduced-motion: reduce)')
  const pieces = new Map<Element, Piece>(), glow = new Spring(0, 200, 1), finger = { x: 0, y: 0 }
  let surface: LiquidSurfaceId = 'graphite', amount = 0.5, picture: WebGLTexture | null = null, painted = '', W = 0, H = 0
  let later = 0, due = '', dueAt = 0, raf = 0, last = 0, quiet = 0, before = '', quality = 1, slow = 0, count = 0, held: Piece | null = null, stopped = false

  const wake = () => { quiet = 0; if (!raf && !stopped) { last = performance.now(); raf = requestAnimationFrame(frame) } }
  const fit = () => {
    const w = innerWidth, h = innerHeight, px = Math.min(devicePixelRatio || 1, 2, R.maxTexture / Math.max(w, h)) * quality, key = `${w} ${h} ${px}`
    if (canvas.dataset.fit !== key) { canvas.dataset.fit = key; W = w; H = h; R.resize(w, h, px) }
    const scene = `${surface} ${w} ${h}`
    if (painted === scene) return
    // Painting takes about 0.1 s, so while the window is being resized the old picture is stretched and the new one waits.
    if (picture && painted.startsWith(`${surface} `)) {
      if (due !== scene) { due = scene; dueAt = performance.now() + 200; clearTimeout(later); later = window.setTimeout(wake, 210) }
      if (performance.now() < dueAt) return
    }
    painted = scene; picture = R.upload(paintBackdrop(surface, w, h), picture)
  }

  const frame = (now: number) => {
    raf = 0
    const ms = now - last, dt = clamp(ms / 1000, 0.001, 0.05); last = now
    // Slow frames: draw fewer pixels, down to half.
    if (ms < 100) { slow += ms; if (++count === 40) { if (slow / 40 > 22 && quality > 0.5) quality -= 0.25; count = slow = 0 } }
    fit()
    const rem = parseFloat(getComputedStyle(root).fontSize), shapes: object[] = [], over: object[] = [], seen = new Set<Element>()
    let where = `${surface} ${amount} ${W} ${H} ${quality}`, moving = false
    for (const { at, kind, tint, bend, over: top } of PARTS) for (const el of document.querySelectorAll<HTMLElement>(at)) {
      const b = el.getBoundingClientRect(); if (b.width < 2 || b.height < 2 || getComputedStyle(el).position === 'fixed') continue // the bar on small screens floats over text, so it blurs that itself
      seen.add(el)
      // In the hand a pane floats over the others' text, so the browser draws it (liquid.css); its glass is back the moment it lands.
      if (el.closest('.held, .landing')) { moving = true; continue }
      let p = pieces.get(el)
      if (!p) { p = { show: new Spring(calm.matches ? 1 : 0, 170, 0.8), press: new Spring(0, 420, 0.55), swell: new Spring(0, 260, 0.42), width: b.width }; p.show.to = 1; pieces.set(el, p) }
      // Liquid: a side that is moving runs ahead of the layout a little and swings back.
      if (!calm.matches && at === '.lq-side') p.swell.to = clamp((b.width - p.width) / dt * 0.012, -14, 14)
      p.width = b.width
      for (const s of [p.show, p.press, p.swell]) { for (let i = 0; i < 4; i++) s.step(dt / 4); if (s.still) { s.v = s.to; s.s = 0 } else moving = true }
      where += ` ${b.x.toFixed(1)} ${b.y.toFixed(1)} ${b.width.toFixed(1)} ${b.height.toFixed(1)}`
      const m = { ...material(kind, Math.min(b.width, b.height), 0), ...bend }, f = 0.5 - amount, grow = p.press.v * 5, k = 0.94 + 0.06 * p.show.v
      const radius = kind === 'bar' ? 99 : Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 2.4 * rem, b.width / 2)
      ;(top ? over : shapes).push({ ...m, x: b.x + b.width / 2 + p.swell.v / 2, y: b.y + b.height / 2, w: (b.width + grow + p.swell.v) * k, h: (b.height + grow) * k, r: radius, merge: 0, show: clamp(p.show.v, 0, 1),
        edge: Math.min(m.edge, b.width / 2), tint: clamp(tint + f * (f > 0 ? 0.5 : 0.12), 0.05, 0.92), frost: m.frost * 2 ** (f * 3) })
    }
    for (const el of pieces.keys()) if (!seen.has(el)) { pieces.delete(el); moving = true }
    for (let i = 0; i < 4; i++) glow.step(dt / 4)
    if (glow.still) { glow.v = glow.to; glow.s = 0 } else moving = true
    R.frame({ light: LIGHT, touch: { ...finger, glow: glow.v, radius: 90 }, drawScene: () => R.drawSprite(picture!, 0, 0, W, H), layers: over.length ? [{ shapes }, { shapes: over }] : [{ shapes }] })
    quiet = moving || where !== before ? 0 : quiet + 1; before = where
    if (quiet < 4) raf = requestAnimationFrame(frame)
  }

  const down = (e: PointerEvent) => {
    wake()
    const el = (e.target as Element).closest?.(PARTS.map(p => p.at).join()), p = el && pieces.get(el)
    if (!p || calm.matches) return
    held = p; finger.x = e.clientX; finger.y = e.clientY; glow.to = 1
    if (el.matches('.hd-r, .cn, .seg')) p.press.to = 1 // only the small ones swell; behind text it would look like a slip
    wake()
  }
  const drag = (e: PointerEvent) => { if (root.dataset.lift) wake(); if (held) { finger.x = e.clientX; finger.y = e.clientY; wake() } }
  const up = () => { if (held) { held.press.to = 0; held = null; glow.to = 0; wake() } }
  const lost = (e: Event) => { e.preventDefault(); stop(); onLost() }

  // Whatever can move a piece wakes it: sizes, the page changing under it, scrolling (one column on small screens).
  const sizes = new ResizeObserver(wake), watch = () => { sizes.disconnect(); for (const { at } of PARTS) for (const el of document.querySelectorAll(at)) sizes.observe(el) }
  const tree = new MutationObserver(() => { watch(); wake() }), main = canvas.parentElement!
  watch(); tree.observe(main, { childList: true }); for (const el of main.querySelectorAll('.lq-main')) tree.observe(el, { childList: true })
  const on: [string, (e: never) => void][] = [['resize', wake], ['scroll', wake], ['pointerdown', down], ['pointermove', drag], ['pointerup', up], ['pointercancel', up]]
  for (const [t, f] of on) addEventListener(t, f as EventListener, { passive: true })
  canvas.addEventListener('webglcontextlost', lost)
  root.dataset.glass = 'on'; wake()

  const stop = () => {
    stopped = true; cancelAnimationFrame(raf); clearTimeout(later); sizes.disconnect(); tree.disconnect(); delete root.dataset.glass
    for (const [t, f] of on) removeEventListener(t, f as EventListener)
    canvas.removeEventListener('webglcontextlost', lost)
  }
  return { set: (s, a) => { surface = s; amount = a; wake() }, stop: () => { stop(); R.gl.getExtension('WEBGL_lose_context')?.loseContext() } }
}
