import { AnimatePresence, motion } from 'motion/react'
import { useDispatch, useNow, useSnapshot, useUi } from '../../data/DataProvider.tsx'
import { dueDays, fmtShortDate } from '../../data/derive.ts'
import type { Assignment } from '../../data/types.ts'
import { Grip } from '../icons.tsx'
import { Panel } from '../Panel.tsx'
import { DoneSection } from './DoneSection.tsx'
import { DueTag } from './DueTag.tsx'
import { useReorder } from './useReorder.ts'
import { useMotion } from '../../motion.ts'
import './lists.css'


export function AssignmentsPanel() {
  const { row: rowMotion } = useMotion()
  const { assignments } = useSnapshot(); const dispatch = useDispatch(); const now = useNow()
  const { ui, setDoneOpen } = useUi()
  const open = assignments.filter(a => a.status === 'todo').sort((a, b) => a.sortOrder - b.sortOrder)
  const done = assignments.filter(a => a.status === 'completed').sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''))
  const dep = open.map(a => a.id).join() + '|' + done.length
  const { rowClass, rowProps, gripProps } = useReorder(open.map(a => a.id), ids => dispatch({ type: 'assignment.reorder', ids }))
  const toggle = (a: Assignment) => dispatch({ type: 'assignment.setStatus', targetId: a.id, status: a.status === 'todo' ? 'completed' : 'todo' })

  const text = (a: Assignment) => <span className="tx"><span className="t1">{a.title}</span><span className="t2">{a.course} · {fmtShortDate(a.dueAt)}</span></span>

  return (
    <Panel title="Assignments" className="assignments">
      <div className="list-scroll capped">
        <ul>
          <AnimatePresence initial={false} mode="popLayout">
            {open.map((a, i) => (
              <motion.li key={a.id} layout layoutDependency={dep} className={`row dr ${rowClass(a.id)}`} {...rowMotion}>
                <div className="ri" {...rowProps(a.id, i)}>
                  <button type="button" className="grip" {...gripProps(a.id, i, a.title)}><Grip /></button>
                  <DueTag days={dueDays(a.dueAt, now)} done={false} onToggle={() => toggle(a)} name={a.title}>{text(a)}</DueTag>
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
        <DoneSection count={done.length} open={ui.doneOpen.assignments} onToggle={() => setDoneOpen('assignments', !ui.doneOpen.assignments)}>
          <AnimatePresence initial={false} mode="popLayout">
            {done.map(a => (
              <motion.li key={a.id} layout layoutDependency={dep} className="row" {...rowMotion}>
                <span className="gs" aria-hidden="true" />
                <DueTag days={dueDays(a.dueAt, now)} done onToggle={() => toggle(a)} name={a.title}>{text(a)}</DueTag>
              </motion.li>
            ))}
          </AnimatePresence>
        </DoneSection>
      </div>
    </Panel>
  )
}
