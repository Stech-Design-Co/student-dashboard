import type { ReactNode } from 'react'
import { Check } from '../icons.tsx'

export interface Row { value: string; label: ReactNode; on?: boolean }
/** The choices in a drop-down. The keys stay with the field; `at` is the one they are on. */
export function List({ id, label, rows, at, keys, onAt, onPick }: { id: string; label: string; rows: Row[]; at: number; keys: boolean; onAt: (i: number) => void; onPick: (value: string) => void }) {
  return (
    <div className="fd-list" id={id} role="listbox" aria-label={label} data-keys={keys || undefined}>
      {rows.map((r, i) => (
        <button key={r.value} id={`${id}-${i}`} type="button" role="option" tabIndex={-1} aria-selected={!!r.on} className={i === at ? 'cm-item fd-opt at' : 'cm-item fd-opt'}
          onPointerMove={() => onAt(i)} onClick={() => onPick(r.value)}>
          <span>{r.label}</span>{r.on && <Check size={12} />}
        </button>
      ))}
    </div>
  )
}
/** Scroll the list, and only the list, so the row is in view. */
export const reveal = (id: string, i: number) => {
  const o = document.getElementById(`${id}-${i}`), c = o?.parentElement
  if (o && c && (o.offsetTop < c.scrollTop || o.offsetTop + o.offsetHeight > c.scrollTop + c.clientHeight)) c.scrollTop = o.offsetTop - (c.clientHeight - o.offsetHeight) / 2
}
