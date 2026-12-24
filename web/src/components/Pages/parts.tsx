import type { MouseEvent, ReactNode } from 'react'
import { dayDiff, fmtShortDate } from '../../data/derive.ts'
import { useDispatch, useSnapshot } from '../../data/DataProvider.tsx'
import type { Planned, Task } from '../../data/plan.ts'
import { useHold } from '../Lists/useHold.ts'

/** Small button at the end of a row. Pressed with the keyboard, focus moves on to the same button in the next row, because this row leaves. */
export function Act({ act, label, pressed, stays, focus, onClick, children }: { act: string; label: string; pressed?: boolean; stays?: boolean; focus?: boolean; onClick: () => void; children: ReactNode }) {
  const click = (e: MouseEvent<HTMLButtonElement>) => {
    if (e.detail === 0 && !stays) {
      const li = e.currentTarget.closest('li'), same = (n?: Element | null) => n?.querySelector<HTMLElement>(`[data-act="${act}"]`)
      const next = same(li?.nextElementSibling) ?? same(li?.previousElementSibling) ?? li?.closest<HTMLElement>('.pg')?.querySelector<HTMLElement>('input, button')
      next?.focus()
    }
    onClick()
  }
  return <button type="button" className={pressed ? 'act on' : 'act'} data-act={act} autoFocus={focus} aria-label={label} aria-pressed={pressed} onClick={click}>{children}</button>
}

/** Ticked with the keyboard, the row leaves: move on to the next row's box. Call it just before the change is made. */
export function passTick(id: string) {
  const li = document.querySelector(`.pg li[data-row="${CSS.escape(id)}"]`), box = (n?: Element | null) => n?.querySelector<HTMLElement>('input[type="checkbox"]')
  if (li && document.activeElement === box(li) && box(li)!.matches(':focus-visible')) (box(li.nextElementSibling) ?? box(li.previousElementSibling))?.focus()
}

export const Search = ({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) =>
  <input type="search" className="gi pg-search" placeholder={label} aria-label={label} value={value} onChange={e => onChange(e.target.value)} />

export const matches = (q: string, ...texts: (string | null)[]): boolean => {
  const all = texts.join(' ').toLowerCase()
  return q.toLowerCase().split(/\s+/).every(w => all.includes(w))
}

/** "today", "tomorrow", "Fri", then "Nov 14". */
export function fmtDay(iso: string, now: Date): string {
  const n = dayDiff(now, new Date(iso))
  return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n > 1 && n < 7 ? new Date(iso).toLocaleDateString(undefined, { weekday: 'short' }) : fmtShortDate(iso)
}

export const taskName = (t: Task & { name?: string | null }): string => t.name || (t.kind === 'exam' ? `Study for ${t.title}` : t.title)
export const taskInfo = (t: Task, now: Date): string =>
  t.kind === 'todo' ? 'To-do' : `${t.course} · ${t.kind === 'exam' ? 'exam' : 'due'} ${fmtDay(t.date!, now)}`

/** Ticks in the plan. On an assignment or exam: today's work on it is done, the thing itself stays open. A to-do is simply done. */
export function usePlanTick(items: Planned[], before?: (ref: string) => void) {
  const s = useSnapshot(), dispatch = useDispatch()
  return useHold(items.map(t => ({ id: t.ref, status: t.status })), (ref, status) => {
    const t = items.find(x => x.ref === ref); if (!t) return
    before?.(ref)
    if (t.kind === 'todo') return dispatch({ type: 'todo.setStatus', targetId: t.id, status })
    dispatch({ type: 'plan.setDone', ref: t.ref, done: status === 'completed' })
    // Done here because the thing itself was marked done in its own list: reopen that too, or the tick can't come off.
    if (status === 'todo' && (t.kind === 'exam' ? s.exams : s.assignments).some(x => x.id === t.id && x.status === 'completed')) dispatch({ type: `${t.kind}.setStatus`, targetId: t.id, status })
  })
}
