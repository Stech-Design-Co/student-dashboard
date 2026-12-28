// The page's size follows the window (a vw-based root), so it would cancel the browser's zoom and Ctrl+ would do nothing.
// The zoom is set as --zoom on <html>, and tokens.css feeds it into the root size.
// Zoom changes innerWidth (CSS px) but not outerWidth, so outer/inner reads it, also on a page opened already zoomed.
// Brave hides that on purpose (outer is inner plus 0 to 8): there the zoom is followed through devicePixelRatio, and remembered.
// ponytail: docked devtools or a browser side panel inflate the ratio; off-level ratios (over 2% from a zoom level) fall back to 1.
import { readJson, writeJson } from './data/storage.ts'

const LEVELS = [0.25, 1 / 3, 0.5, 2 / 3, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5]
const level = (r: number): number | undefined => LEVELS.find(z => Math.abs(z - r) / z <= 0.02)

export function measureZoom(outer: number, inner: number): number {
  if (!(outer > 0) || !(inner > 0)) return 1
  return level(outer / inner) ?? 1
}

/** The window as last seen: screen pixels per CSS pixel, its size in CSS pixels, and the zoom that was read. */
export interface Seen { dpr: number; w: number; h: number; zoom: number }

/** A screen's own scale: 100%, 125%, 150% and so on, never under 100%. */
const screenScale = (s: number) => s > 0.995 && Math.abs(s * 4 - Math.round(s * 4)) < 0.02
/** With nothing to go by: the zoom nearest 100% that leaves a screen's scale. */
const guess = (dpr: number) => [...LEVELS].sort((a, b) => Math.abs(Math.log(a)) - Math.abs(Math.log(b))).find(z => screenScale(dpr / z)) ?? 1

/** The zoom out of the pixel ratio, which is the screen's scale times the zoom. A zoom leaves the window as many screen pixels wide and high;
 *  another screen, or another scale for it, doesn't, and there the browser keeps its zoom. */
export function zoomSeen(last: Seen | null, dpr: number, w: number, h: number): Seen {
  if (!last) return { dpr, w, h, zoom: guess(dpr) }
  // CSS sizes are whole numbers, so the screen pixels come out a few off.
  const same = (a: number, b: number) => Math.abs(a - b) <= dpr + last.dpr + 2
  const zoom = same(w * dpr, last.w * last.dpr) && same(h * dpr, last.h * last.dpr) ? level(last.zoom * dpr / last.dpr) : last.zoom
  return { dpr, w, h, zoom: zoom && screenScale(dpr / zoom) ? zoom : guess(dpr) }
}

const KEY = 'sd.zoom' // of this browser on this device, not of a person
const isSeen = (v: unknown): v is Seen => !!v && (['dpr', 'w', 'h', 'zoom'] as const).every(k => (v as Seen)[k] > 0)

export function watchZoom() {
  const brave = 'brave' in navigator
  const stored = brave ? readJson<unknown>(KEY, null) : null
  let last = isSeen(stored) ? stored : null, settling = 0
  const set = () => {
    let zoom: number
    if (brave) {
      const now = zoomSeen(last, devicePixelRatio, innerWidth, innerHeight)
      zoom = now.zoom
      // Kept once it has settled: between two screens the ratio can change a moment before the window's size does.
      clearTimeout(settling)
      settling = window.setTimeout(() => { last = now; writeJson(KEY, now) }, 300)
    } else zoom = measureZoom(window.outerWidth, window.innerWidth)
    document.documentElement.style.setProperty('--zoom', String(zoom))
  }
  set()
  window.addEventListener('resize', set)
  // Moved to another screen, the window may keep its size: then only the pixel ratio says so.
  const onRatio = () => matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', () => { set(); onRatio() }, { once: true })
  if (brave) onRatio()
}
