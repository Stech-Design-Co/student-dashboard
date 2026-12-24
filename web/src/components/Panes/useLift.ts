import { createElement, useEffect, useRef, type PointerEvent as Press } from 'react'
import { flushSync } from 'react-dom'
import { canSplit, move, type CellId, type Layout, type Side } from './layout.ts'

/** Pixels before a press becomes a drag. */
const SLACK = 4
const SETTLE: KeyframeAnimationOptions = { duration: 200, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }

/** Picking a pane up by its grip. The pane in hand follows the pointer 1:1, written straight to its style; nothing renders until it lands. */
export function useLift(layout: Layout, box: (id: CellId) => HTMLElement, arrange: (l: Layout, then?: () => void) => void) {
  const mark = useRef<HTMLDivElement>(null)
  const drop = useRef<(() => void) | null>(null)
  useEffect(() => () => drop.current?.(), []) // the page changed under the drag

  const lift = (e: Press<HTMLElement>, id: CellId) => {
    if (e.button || drop.current) return
    const el = box(id), x0 = e.clientX, y0 = e.clientY, home = el.getBoundingClientRect(), beside = canSplit(layout, id)
    // Nothing else moves while a pane is in hand, so the places are measured once.
    const cells = layout.flatMap(c => c.cells.map(x => ({ id: x.id, at: box(x.id).parentElement!.getBoundingClientRect(), col: box(x.id).parentElement!.parentElement!.getBoundingClientRect() })))
    let up = false, next = layout

    const aim = (x: number, y: number) => {
      const c = cells.find(k => x >= k.at.left && x <= k.at.right && y >= k.at.top && y <= k.at.bottom)
      const m = mark.current!
      next = layout
      let r = { left: home.left, top: home.top, width: home.width, height: home.height }
      if (c && c.id !== id) {
        const fx = (x - c.at.left) / c.at.width, side: Side = beside && fx < 0.25 ? 'left' : beside && fx > 0.75 ? 'right' : y < c.at.top + c.at.height / 2 ? 'top' : 'bottom'
        const to = move(layout, id, c.id, side)
        if (to !== layout) {
          next = to
          const { left, top, width, height } = side === 'left' || side === 'right' ? c.col : c.at
          r = side === 'left' ? { left, top, width: width / 2, height } : side === 'right' ? { left: left + width / 2, top, width: width / 2, height }
            : { left, top: side === 'top' ? top : top + height / 2, width, height: height / 2 }
        }
      }
      m.classList.toggle('home', next === layout)
      Object.assign(m.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` })
    }
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return
      const dx = ev.clientX - x0, dy = ev.clientY - y0
      if (!up) {
        if (Math.hypot(dx, dy) < SLACK) return
        up = true
        document.documentElement.dataset.lift = id
        el.style.transformOrigin = `${x0 - home.left}px ${y0 - home.top}px`
        // A big pane shrinks in the hand, or it would hide the places it can go.
        el.style.setProperty('--held', String(Math.min(0.97, innerWidth * 0.36 / home.width, innerHeight * 0.5 / home.height)))
        el.classList.add('held')
      }
      el.style.translate = `${dx}px ${dy}px`
      aim(ev.clientX, ev.clientY)
    }
    const end = (keep: boolean) => {
      removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); removeEventListener('pointercancel', cancel); removeEventListener('blur', cancel); removeEventListener('keydown', onKey, true)
      drop.current = null
      if (!up) return
      const was = el.getBoundingClientRect()
      delete document.documentElement.dataset.lift
      const settle = () => {
        el.classList.remove('held'); el.style.translate = el.style.transformOrigin = ''; el.style.removeProperty('--held')
        if (!el.isConnected || matchMedia('(prefers-reduced-motion: reduce)').matches) return
        const now = el.getBoundingClientRect()
        el.classList.add('landing')
        el.animate([{ transformOrigin: '0 0', transform: `translate(${was.left - now.left}px, ${was.top - now.top}px) scale(${was.width / now.width})` }, { transformOrigin: '0 0', transform: 'none' }], SETTLE)
          .finished.finally(() => { el.classList.remove('landing'); dispatchEvent(new Event('resize')) }) // the calendars button is pinned to where its place is now
      }
      if (keep && next !== layout) flushSync(() => arrange(next, settle)); else settle()
    }
    const onUp = (ev: PointerEvent) => { if (ev.pointerId === e.pointerId) end(true) }
    const cancel = () => end(false)
    const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); end(false) } }
    // On window, not by pointer capture, like the lines between the panes.
    addEventListener('pointermove', onMove); addEventListener('pointerup', onUp); addEventListener('pointercancel', cancel); addEventListener('blur', cancel); addEventListener('keydown', onKey, true)
    drop.current = cancel
  }
  return { lift, land: createElement('div', { ref: mark, className: 'pn-land', 'aria-hidden': true }) }
}
