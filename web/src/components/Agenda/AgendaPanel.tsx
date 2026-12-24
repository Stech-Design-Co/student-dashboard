import { motion } from 'motion/react'
import { useDispatch, useNow, useSnapshot } from '../../data/DataProvider.tsx'
import { dayKey, planView } from '../../data/plan.ts'
import type { Ref } from '../../data/types.ts'
import { Grip } from '../icons.tsx'
import { useListMotion, useReorderKey } from '../Lists/listMotion.ts'
import { useReorder } from '../Lists/useReorder.ts'
import { taskName } from '../Pages/parts.tsx'
import { Panel } from '../Panel.tsx'
import '../Lists/lists.css'
import './agenda.css'

/** Today's plan from the Planner page. The order is the plan's: moving a row here moves it there. What's done today leaves. */
export function AgendaPanel() {
  const { row } = useListMotion(), now = useNow(), dispatch = useDispatch()
  const { today, done } = planView(useSnapshot(), now)
  const ids = today.map(t => t.ref), dep = useReorderKey(ids)
  const { rowClass, rowProps, gripProps } = useReorder(ids, (to, ref) =>
    dispatch({ type: 'plan.put', ref: ref as Ref, day: dayKey(now), before: (to[to.indexOf(ref) + 1] ?? null) as Ref | null }))
  return (
    <Panel title="Agenda" grow className="agenda-panel">
      <div className="list-scroll">
        <ul>
          {today.map((t, i) => (
            <motion.li key={t.ref} layout layoutDependency={dep} transition={row.transition} className={`row ag dr ${rowClass(t.ref)}`}>
              <div className="ri" {...rowProps(t.ref, i)}>
                <button type="button" className="grip" title="Drag to change your plan’s order" {...gripProps(t.ref, i, taskName(t))}><Grip /></button>
                <span className="ag-n">{i + 1}.</span>
                <span className="t1 ag-title" title={taskName(t)}>{taskName(t)}</span>
              </div>
            </motion.li>
          ))}
        </ul>
        {!today.length && <p className="t2">{done.length ? 'That’s everything for today.' : 'Nothing planned for today.'}</p>}
      </div>
    </Panel>
  )
}
