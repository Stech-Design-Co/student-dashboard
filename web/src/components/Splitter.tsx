import { useRef } from 'react'
import { useUi } from '../data/DataProvider.tsx'

const clamp = (n: number) => Math.round(Math.min(85, Math.max(15, n)))

/** Drag handle in the gap between Assignments and Exams. Live drag writes --split on the column; the pref saves on release. */
export function Splitter() {
  const { ui, setLeftSplit } = useUi()
  const live = useRef<number | null>(null)
  const col = (el: HTMLElement) => el.parentElement as HTMLElement
  const show = (el: HTMLElement, pct: number) => { col(el).style.setProperty('--split', `${pct}%`); col(el).classList.add('split-set') }
  const nudge = (d: number) => setLeftSplit(clamp((ui.leftSplit ?? 50) + d))
  return (
    <div className="splitter" role="separator" aria-orientation="horizontal" aria-label="Resize assignments and exams"
      aria-valuemin={15} aria-valuemax={85} aria-valuenow={ui.leftSplit ?? undefined} tabIndex={0}
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.classList.add('dragging') }}
      onPointerMove={e => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
        const r = col(e.currentTarget).getBoundingClientRect()
        live.current = clamp(((e.clientY - r.top) / r.height) * 100)
        show(e.currentTarget, live.current)
      }}
      onPointerUp={e => { e.currentTarget.classList.remove('dragging'); if (live.current !== null) setLeftSplit(live.current); live.current = null }}
      onDoubleClick={() => setLeftSplit(null)}
      onKeyDown={e => { if (e.key === 'ArrowUp') { e.preventDefault(); nudge(-2) } else if (e.key === 'ArrowDown') { e.preventDefault(); nudge(2) } }}
    />
  )
}
