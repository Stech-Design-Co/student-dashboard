import { useRef } from 'react'
import { useUi, type SplitKey } from '../data/DataProvider.tsx'

/** Column props: a saved split adds .split-set and --split (the upper panel's share); otherwise CSS defaults apply. */
export const splitCol = (cls: string, split: number | null) =>
  split === null ? { className: cls } : { className: `${cls} split-set`, style: { ['--split' as string]: String(split) } }

const clamp = (n: number) => Math.round(Math.min(85, Math.max(15, n)))

/** Drag handle between two panels in a column. --split is the upper panel's share of the pair (CSS turns it into flex ratios);
 *  live drags write it on the column, the pref saves on release. Double-click resets. */
export function Splitter({ k, label }: { k: SplitKey; label: string }) {
  const { ui, setSplit } = useUi()
  const live = useRef<number | null>(null)
  const show = (el: HTMLElement, pct: number) => { const c = el.parentElement!; c.style.setProperty('--split', String(pct)); c.classList.add('split-set') }
  const nudge = (el: HTMLElement, d: number) => {
    const a = (el.previousElementSibling as HTMLElement).getBoundingClientRect().height
    const b = (el.nextElementSibling as HTMLElement).getBoundingClientRect().height
    setSplit(k, clamp((ui[k] ?? (a / (a + b)) * 100) + d))
  }
  return (
    <div className="splitter" role="separator" aria-orientation="horizontal" aria-label={label}
      aria-valuemin={15} aria-valuemax={85} aria-valuenow={ui[k] ?? undefined} tabIndex={0}
      onPointerDown={e => {
        // Track on window, not via pointer capture: something in the right column drops capture mid-drag.
        e.preventDefault()
        const el = e.currentTarget
        el.classList.add('dragging')
        const move = (ev: PointerEvent) => {
          const a = (el.previousElementSibling as HTMLElement).getBoundingClientRect()
          const b = (el.nextElementSibling as HTMLElement).getBoundingClientRect()
          live.current = clamp(((ev.clientY - a.top) / (b.bottom - a.top)) * 100)
          show(el, live.current)
        }
        const up = () => {
          window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up)
          el.classList.remove('dragging'); if (live.current !== null) setSplit(k, live.current); live.current = null
        }
        window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
      }}
      onDoubleClick={e => { e.currentTarget.parentElement!.classList.remove('split-set'); setSplit(k, null) }}
      onKeyDown={e => { if (e.key === 'ArrowUp') { e.preventDefault(); nudge(e.currentTarget, -2) } else if (e.key === 'ArrowDown') { e.preventDefault(); nudge(e.currentTarget, 2) } }}
    />
  )
}
