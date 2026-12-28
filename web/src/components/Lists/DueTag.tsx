import { useRef, type MouseEvent, type ReactNode } from 'react'
import { dueClass, dueTag } from '../../data/derive.ts'
import { Check } from '../icons.tsx'
import { useTwice } from './useHold.ts'

interface Props { /** null: nothing is due, so the tag is only a box to tick. */ days: number | null; done: boolean; onToggle: () => void; name: string; children: ReactNode; /** A double click on the text opens this instead; a single one then waits a moment. */ onEdit?: (from: HTMLElement) => void; /** It's past without being ticked: says so where the days stand. */ over?: boolean; /** An email: ticking it resolves it. */ resolves?: boolean }

/** The due-date tag that is also the checkbox. Wraps the row text so clicking the title toggles too. */
export function DueTag({ days, done, onToggle, name, children, onEdit, over, resolves }: Props) {
  const box = useRef<HTMLInputElement>(null)
  const twice = useTwice(onToggle, () => onEdit?.(box.current!))
  const onText = (e: MouseEvent) => !!onEdit && !(e.target as Element).closest('input, .tg') // the box and the tag tick at once
  return (
    <label className={`tk${done ? ' is-done' : over ? ' is-over' : ''}${onEdit ? ' opens' : ''}`}
      onClick={e => { if (!onText(e) || !e.detail) return; e.preventDefault(); twice.click(e.detail) }} onDoubleClick={e => { if (onText(e)) twice.dblclick() }}>
      <input ref={box} type="checkbox" checked={done} onChange={onToggle} aria-label={resolves ? `${done ? 'Reopen' : 'Resolve'} ${name}` : done ? `Mark ${name} not done` : `Mark ${name} done`} />
      <span className={done ? 'tg done' : over ? 'tg over' : days === null ? 'tg none' : `tg ${dueClass(days)}`}>{done || (!over && days === null) ? <Check /> : <span className="d">{over ? 'Over' : dueTag(days!)}</span>}</span>
      {children}
    </label>
  )
}
