import type { CSSProperties } from 'react'
import { useUi } from '../../data/DataProvider.tsx'
import { NAV_DEFAULT, NAV_ICONS, NAV_MAX, nudge, settle, shownWidth, type Nav } from './nav.ts'

/** For .bp: everything in the sidebar follows this one number (blueprint.css). */
export const navStyle = (nav: Nav) => ({ '--nav': shownWidth(nav) }) as CSSProperties

/** The line beside the sidebar: drag it, or use the arrow keys. Double-click puts the width back.
 *  While dragging only the number changes, nothing is saved or built anew. */
export function BlueprintNavEdge() {
  const { ui, setBlueprint } = useUi(), { navOpen, navWidth } = ui.themes.blueprint, nav: Nav = { navOpen, navWidth }
  // Also written by hand: React leaves a number alone that it thinks hasn't changed.
  const rest = (el: HTMLElement, next: Nav) => { el.parentElement!.style.setProperty('--nav', String(shownWidth(next))); setBlueprint(next) }
  return (
    <div className="splitter sideways bp-edge" role="separator" aria-orientation="vertical" aria-label="Resize sidebar" tabIndex={0}
      aria-valuemin={Math.round(NAV_ICONS)} aria-valuemax={NAV_MAX} aria-valuenow={Math.round(shownWidth(nav))} aria-valuetext={navOpen ? `${Math.round(navWidth / NAV_MAX * 100)}%` : 'Icons only'}
      onPointerDown={e => {
        if (e.button) return
        e.preventDefault()
        const el = e.currentTarget, main = el.parentElement!, x0 = e.clientX, w0 = shownWidth(nav), rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
        let w: number | null = null
        const move = (ev: PointerEvent) => {
          if (w === null && ev.clientX === x0) return
          w = Math.min(NAV_MAX, Math.max(NAV_ICONS, w0 + (ev.clientX - x0) / rem))
          main.classList.add('sizing'); main.style.setProperty('--nav', String(w))
        }
        const end = (ev: PointerEvent) => {
          removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end)
          el.classList.remove('dragging'); main.classList.remove('sizing')
          if (w !== null) rest(el, ev.type === 'pointerup' ? settle(w, nav) : nav)
        }
        el.classList.add('dragging')
        addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end)
      }}
      onDoubleClick={e => rest(e.currentTarget, { navOpen: true, navWidth: NAV_DEFAULT })}
      onKeyDown={e => {
        const dir = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
        if (dir) { e.preventDefault(); rest(e.currentTarget, nudge(dir, nav)) }
      }}
    />
  )
}
