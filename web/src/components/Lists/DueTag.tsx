import type { ReactNode } from 'react'
import { dueClass, dueTag } from '../../data/derive.ts'
import { Check } from '../icons.tsx'

interface Props { /** null: nothing is due, so the tag is only a box to tick. */ days: number | null; done: boolean; onToggle: () => void; name: string; children: ReactNode }

/** The due-date tag that is also the checkbox. Wraps the row text so clicking the title toggles too. */
export function DueTag({ days, done, onToggle, name, children }: Props) {
  return (
    <label className={done ? 'tk is-done' : 'tk'}>
      <input type="checkbox" checked={done} onChange={onToggle} aria-label={done ? `Mark ${name} not done` : `Mark ${name} done`} />
      <span className={done ? 'tg done' : days === null ? 'tg none' : `tg ${dueClass(days)}`}>{done || days === null ? <Check /> : <span className="d">{dueTag(days)}</span>}</span>
      {children}
    </label>
  )
}
