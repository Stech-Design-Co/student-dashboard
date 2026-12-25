import { AnimatePresence, motion } from 'motion/react'
import { useDispatch, useNow, useSnapshot, useUi } from '../../data/DataProvider.tsx'
import { dueDays, fmtShortDate } from '../../data/derive.ts'
import type { Assignment } from '../../data/types.ts'
import { Drift } from '../Blueprint/Drift.tsx'
import { Grip } from '../icons.tsx'
import { Panel } from '../Panel.tsx'
import { DoneSection, None } from './DoneSection.tsx'
import { DueTag } from './DueTag.tsx'
import { useReorder } from './useReorder.ts'
import { useListMotion, useReorderKey } from './listMotion.ts'
import { useHold } from './useHold.ts'
import { useRowMenu } from './RowMenu.tsx'
import { AddWork, EditWork, useWork } from './WorkForm.tsx'
import './lists.css'


export function AssignmentsPanel() {
  const { row: rowMotion } = useListMotion()
  const { assignments } = useSnapshot(); const dispatch = useDispatch(); const now = useNow()
  const { ui, setDoneOpen } = useUi()
  const open = assignments.filter(a => a.status === 'todo').sort((a, b) => a.sortOrder - b.sortOrder || Date.parse(a.dueAt) - Date.parse(b.dueAt))
  const done = assignments.filter(a => a.status === 'completed').sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''))
  const dep = useReorderKey(open.map(a => a.id))
  const { rowClass, rowProps, gripProps } = useReorder(open.map(a => a.id), ids => dispatch({ type: 'assignment.reorder', ids }), 'assignment')
  const hold = useHold(assignments, (id, status) => dispatch({ type: 'assignment.setStatus', targetId: id, status }))
  const toggle = (a: Assignment) => hold.toggle(a.id)
  const menu = useRowMenu(), { openWork } = useWork()
  const edit = (a: Assignment) => (from: HTMLElement) => openWork('assignment', a.id, from)
  const isDone = (a: Assignment) => hold.shown(a.id, a.status) === 'completed'

  const text = (a: Assignment) => <span className="tx"><span className="t1">{a.title}</span><span className="t2">{a.course && `${a.course} · `}<span className="nb">{fmtShortDate(a.dueAt)}</span></span></span>

  return (
    <Panel title="Assignments" className="assignments" right={<AddWork kind="assignment" />}>
      <div className="list-scroll capped">
        <ul>
          <AnimatePresence initial={false}>
            {open.map((a, i) => (
              <motion.li key={a.id} layout layoutDependency={dep} className={`row dr ${rowClass(a.id)}`} {...rowMotion} onContextMenu={menu.work('assignment', a.id)}>
                <div className="ri" {...rowProps(a.id, i)}>
                  <button type="button" className="grip" {...gripProps(a.id, i, a.title)}><Grip /></button>
                  <DueTag days={dueDays(a.dueAt, now)} done={isDone(a)} onToggle={() => toggle(a)} name={a.title} onEdit={edit(a)}>{text(a)}</DueTag>
                  <EditWork kind="assignment" id={a.id} name={a.title} />
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
        <None when={!open.length}>Nothing due.</None>
        <DoneSection count={done.length} open={ui.doneOpen.assignments} onToggle={() => setDoneOpen('assignments', !ui.doneOpen.assignments)}>
          <AnimatePresence initial={false}>
            {done.map(a => (
              <motion.li key={a.id} className="row" {...rowMotion} onContextMenu={menu.work('assignment', a.id)}>
                <span className="gs" aria-hidden="true" />
                <DueTag days={dueDays(a.dueAt, now)} done={isDone(a)} onToggle={() => toggle(a)} name={a.title} onEdit={edit(a)}>{text(a)}</DueTag>
              </motion.li>
            ))}
          </AnimatePresence>
        </DoneSection>
      </div>
      <Drift />
    </Panel>
  )
}
