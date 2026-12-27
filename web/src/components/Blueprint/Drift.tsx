import { useEffect, useRef } from 'react'
import { useUi, type BlueprintSettings } from '../../data/DataProvider.tsx'
import { cell, CHARS, grain, LEVELS, type Art } from './drift.ts'

/** Fills room that would be empty with quiet, moving characters. Blueprint only. Every one of these is a window onto the same sheet (drift.ts).
 *  It rests while the tab or the window itself is out of sight, and stands still for people who ask for less motion. */
export function Drift() {
  const { ui } = useUi()
  return <DriftLook {...ui.themes.blueprint} on={ui.theme === 'blueprint'} />
}

/** The same window for a page with nobody's settings yet (the sign-in page): it is told how to look. */
export function DriftLook({ art, speed, mode, texture, on = true }: Pick<BlueprintSettings, 'art' | 'speed' | 'mode' | 'texture'> & { on?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => (on ? open(ref.current!) : undefined), [on])
  useEffect(() => { if (on) { sheet.art = art; sheet.speed = speed / 100; run() } }, [on, art, speed, mode, texture])
  return on ? <canvas ref={ref} className="drift" aria-hidden="true" /> : null
}

interface Pane { el: HTMLCanvasElement; seen: boolean; /** Where it stands on the sheet and how big it is; when this changes, all of it is drawn again. */ place: string; at: [number, number]; grains: Float32Array; shown: Uint8Array }
const STEP_MS = 66
/** One clock for all windows. It counts on from where it is, so another speed never makes the picture jump. */
const sheet = { art: 'dunes' as Art, speed: 1, clock: (Date.now() / 1000) % 86_400, last: 0 }
const panes = new Map<Element, Pane>(), calm = matchMedia('(prefers-reduced-motion: reduce)')
let timer = 0, stamps = document.createElement('canvas'), made = ''

/** Every character once in every strength; drawing is only copying from here. */
function cut(size: number, font: string, color: string, cw: number, ch: number) {
  const key = `${size} ${color}`; if (made === key) return
  made = key; stamps = document.createElement('canvas'); stamps.width = cw * CHARS.length; stamps.height = ch * LEVELS
  const g = stamps.getContext('2d')!; g.font = `${size}px ${font}`; g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'
  for (let l = 0; l < LEVELS; l++) { g.globalAlpha = (l + 1) / LEVELS; [...CHARS].forEach((c, i) => g.fillText(c, (i + 0.5) * cw, (l + 0.5) * ch)) }
  for (const p of panes.values()) p.place = ''
}

function draw(p: Pane) {
  const { el } = p, px = devicePixelRatio || 1, w = Math.round(el.clientWidth * px), h = Math.round(el.clientHeight * px)
  if (!w || !h) return
  const css = getComputedStyle(el), size = parseFloat(css.fontSize) * px, cw = Math.max(4, Math.round(size * 0.836)), ch = Math.round(size * 1.3)
  cut(size, css.fontFamily, css.color, cw, ch)
  // A pane in the hand takes its part of the sheet along; where it is put down it shows what belongs there.
  if (!el.closest('.held')) { const r = el.getBoundingClientRect(); p.at = [Math.round((r.left + scrollX) * px), Math.round((r.top + scrollY) * px)] }
  const x0 = Math.floor(p.at[0] / cw), y0 = Math.floor(p.at[1] / ch), dx = x0 * cw - p.at[0], dy = y0 * ch - p.at[1], cols = Math.ceil((w - dx) / cw), rows = Math.ceil((h - dy) / ch)
  const g = el.getContext('2d')!, place = [w, h, dx, dy, x0, y0].join()
  if (p.place !== place) {
    p.place = place; el.width = w; el.height = h // also clears it
    p.shown = new Uint8Array(cols * rows); p.grains = Float32Array.from({ length: cols * rows }, (_, i) => grain(x0 + i % cols, y0 + Math.floor(i / cols)))
  }
  // Only what changed since the last step: a few cells in a hundred.
  for (let y = 0, i = 0; y < rows; y++) for (let x = 0; x < cols; x++, i++) {
    const c = cell(sheet.art, x0 + x, y0 + y, sheet.clock, p.grains[i]); if (c === p.shown[i]) continue
    const left = dx + x * cw, top = dy + y * ch
    if (p.shown[i]) g.clearRect(left, top, cw, ch)
    if (c) g.drawImage(stamps, Math.floor((c - 1) / LEVELS) * cw, ((c - 1) % LEVELS) * ch, cw, ch, left, top, cw, ch)
    p.shown[i] = c
  }
}

function step() {
  const now = performance.now(); sheet.clock += Math.min(0.2, (now - sheet.last) / 1000) * sheet.speed; sheet.last = now
  for (const p of panes.values()) if (p.seen) draw(p)
}
/** Draws once, and goes on if there is anything to see and it may move. */
function run() {
  clearInterval(timer); timer = 0
  if (document.hidden || ![...panes.values()].some(p => p.seen)) return
  const moves = sheet.speed > 0 && !calm.matches
  sheet.last = performance.now(); step(); if (moves) timer = window.setInterval(step, STEP_MS)
}
const view = new IntersectionObserver(l => { for (const e of l) { const p = panes.get(e.target); if (p) p.seen = e.isIntersecting } run() })
const size = new ResizeObserver(l => { for (const e of l) { const p = panes.get(e.target); if (p?.seen) draw(p) } })
document.addEventListener('visibilitychange', run); calm.addEventListener('change', run)

function open(el: HTMLCanvasElement) {
  panes.set(el, { el, seen: false, place: '', at: [0, 0], grains: new Float32Array(), shown: new Uint8Array() }); view.observe(el); size.observe(el)
  return () => { panes.delete(el); view.unobserve(el); size.unobserve(el); run() }
}
