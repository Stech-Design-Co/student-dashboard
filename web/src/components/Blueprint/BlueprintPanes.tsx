import { Fragment, type ReactNode } from 'react'
import type { BlueprintSettings, PaneGroup } from '../../data/DataProvider.tsx'
import { Handle } from '../Splitter.tsx'

export type CellId = 'assignments' | 'exams' | 'todo' | 'calendar' | 'emails' | 'usage' | 'agenda'
type Panes = BlueprintSettings['panes']

const NAME: Record<CellId, string> = { assignments: 'assignments', exams: 'exams', todo: 'to-do', calendar: 'calendar', emails: 'email highlights', usage: 'Claude usage', agenda: 'agenda' }
const DEFAULT: Record<PaneGroup, number[]> = { cols: [1.2, 2, 1.1], left: [2, 1, 1], right: [2, 1, 1] }

/** Home's cells: three columns, the outer two split in three. With onPanes, every line between them can be dragged. */
export function BlueprintPanes({ panes, cell, onPanes }: { panes: Panes; cell: (id: CellId) => ReactNode; onPanes?: (p: Panes) => void }) {
  const share = (g: PaneGroup, i: number) => ({ flexGrow: (panes[g] ?? DEFAULT[g])[i] })

  const handle = (g: PaneGroup, i: number, label: string) => {
    if (!onPanes) return null
    const sideways = g === 'cols', [a, b] = (panes[g] ?? DEFAULT[g]).slice(i)
    /** The group's shares (%) with this pair divided anew. The other panes get the size they have, so only this line moves.
     *  Shown exactly as saved: React leaves a style alone that it thinks hasn't changed. */
    const show = (el: HTMLElement, pct: number): number[] => {
      const all = [...el.parentElement!.children].filter((c): c is HTMLElement => !c.matches('.splitter'))
      const px = all.map(c => (sideways ? c.getBoundingClientRect().width : c.getBoundingClientRect().height)), both = px[i] + px[i + 1]
      px[i] = both * pct / 100; px[i + 1] = both - px[i]
      const sum = px.reduce((x, y) => x + y), shares = px.map(n => Math.round(n / sum * 10_000) / 100)
      all.forEach((c, n) => { c.style.flexGrow = String(shares[n]) })
      return shares
    }
    return (
      <Handle label={label} sideways={sideways} value={Math.round(a / (a + b) * 100)} show={show}
        save={(el, pct) => onPanes({ ...panes, [g]: show(el, pct) })}
        reset={() => { const { [g]: _gone, ...rest } = panes; void _gone; onPanes(rest) }} />
    )
  }
  const cellOf = (id: CellId, g?: PaneGroup, i = 0) => <div className={`bp-c ${id}`} style={g && share(g, i)}>{cell(id)}</div>
  const column = (g: 'left' | 'right', at: number, ids: CellId[]) => (
    <div className="bp-col" style={share('cols', at)}>
      {ids.map((id, i) => <Fragment key={id}>{i > 0 && handle(g, i - 1, `Resize ${NAME[ids[i - 1]]} and ${NAME[id]}`)}{cellOf(id, g, i)}</Fragment>)}
    </div>
  )
  return (
    <div className="bp-grid bp-panes">
      {column('left', 0, ['assignments', 'exams', 'todo'])}
      {handle('cols', 0, 'Resize the left column and the calendar')}
      {cellOf('calendar', 'cols', 1)}
      {handle('cols', 1, 'Resize the calendar and the right column')}
      {column('right', 2, ['emails', 'usage', 'agenda'])}
    </div>
  )
}
