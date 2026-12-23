import { useRef } from 'react'
import { useUi, type SplitKey } from '../data/DataProvider.tsx'

/** Column props: a saved split adds .split-set and --split (the upper panel's share); otherwise CSS defaults apply. */
export const splitCol = (cls: string, split: number | null) =>
  split === null ? { className: cls } : { className: `${cls} split-set`, style: { ['--split' as string]: String(split) } }

interface HandleProps {
  label: string
  /** The handle stands between two panels side by side, not one above the other. */
  sideways?: boolean
  value?: number
  /** The share arrow keys count from, when it isn't the one on screen. */
  from?: number
  /** Show a share while dragging, without saving it. */
  show: (el: HTMLElement, pct: number) => void
  save: (el: HTMLElement, pct: number) => void
  reset: (el: HTMLElement) => void
}

/** The drag handle between two panels. Works in the first one's share of the pair (15 to 85%), and respects their CSS minimum size.
 *  Arrow keys move it, double-click resets. */
export function Handle({ label, sideways, value, from: known, show, save, reset }: HandleProps) {
  const live = useRef<number | null>(null)
  /** Where the pair starts, its size, the first one's share, and that share kept in bounds. */
  const pair = (el: HTMLElement) => {
    const [a, b] = [el.previousElementSibling!, el.nextElementSibling!], [ra, rb] = [a.getBoundingClientRect(), b.getBoundingClientRect()]
    const least = (x: Element) => parseFloat(getComputedStyle(x)[sideways ? 'minWidth' : 'minHeight']) || 0
    const [from, to, sa, sb] = sideways ? [ra.left, rb.right, ra.width, rb.width] : [ra.top, rb.bottom, ra.height, rb.height]
    const keep = (n: number) => Math.min(Math.max(15, Math.min(85, 100 - least(b) / (sa + sb) * 100)), Math.max(15, least(a) / (sa + sb) * 100, n))
    return { from, size: to - from, share: sa / (sa + sb) * 100, keep }
  }
  const [less, more] = sideways ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown']
  return (
    <div className={sideways ? 'splitter sideways' : 'splitter'} role="separator" aria-orientation={sideways ? 'vertical' : 'horizontal'} aria-label={label}
      aria-valuemin={15} aria-valuemax={85} aria-valuenow={value} tabIndex={0}
      onPointerDown={e => {
        // Track on window, not via pointer capture: something in the right column drops capture mid-drag.
        e.preventDefault()
        const el = e.currentTarget
        el.classList.add('dragging')
        const move = (ev: PointerEvent) => {
          const { from, size, keep } = pair(el)
          live.current = keep(((sideways ? ev.clientX : ev.clientY) - from) / size * 100)
          show(el, live.current)
        }
        const up = () => {
          window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up)
          el.classList.remove('dragging'); if (live.current !== null) save(el, live.current); live.current = null
        }
        window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
      }}
      onDoubleClick={e => reset(e.currentTarget)}
      onKeyDown={e => {
        const d = e.key === less ? -2 : e.key === more ? 2 : 0
        if (!d) return
        e.preventDefault()
        const { share, keep } = pair(e.currentTarget)
        save(e.currentTarget, keep((known ?? share) + d))
      }}
    />
  )
}

/** Between two panels in a column, in Atrium and Liquid. --split is the upper panel's share of the pair (CSS turns it into flex ratios);
 *  live drags write it on the column, the pref saves on release. */
export function Splitter({ k, label }: { k: SplitKey; label: string }) {
  const { ui, setSplit } = useUi()
  return (
    <Handle label={label} value={ui[k] ?? undefined} from={ui[k] ?? undefined}
      show={(el, pct) => { const c = el.parentElement!; c.style.setProperty('--split', String(Math.round(pct))); c.classList.add('split-set') }}
      save={(_, pct) => setSplit(k, Math.round(pct))}
      reset={el => { el.parentElement!.classList.remove('split-set'); setSplit(k, null) }} />
  )
}
