import { AnimatePresence, motion } from 'motion/react'
import { useState, type DragEvent, type KeyboardEvent } from 'react'
import { useDispatch, useNow, useSnapshot, useUi } from '../../data/DataProvider.tsx'
import { dueDays, dueTag } from '../../data/derive.ts'
import { planDate, planDay, planView, type Planned } from '../../data/plan.ts'
import { useFirstVisit } from '../../data/planVisit.ts'
import { uid } from '../../data/storage.ts'
import type { Ref } from '../../data/types.ts'
import { Close, Grip } from '../icons.tsx'
import { AddTask } from '../Lists/AddTask.tsx'
import { DoneSection } from '../Lists/DoneSection.tsx'
import { useListMotion, useReorderKey } from '../Lists/listMotion.ts'
import { rolled } from '../Lists/Rolled.tsx'
import { TaskCheck } from '../Lists/TaskCheck.tsx'
import { useRowMenu } from '../Lists/RowMenu.tsx'
import { dropSpot, REF_TYPE } from '../Lists/useReorder.ts'
import { taskName, taskOf, usePlanTick, useRenamePlanned } from '../Pages/parts.tsx'
import { Panel } from '../Panel.tsx'
import '../Lists/lists.css'
import './agenda.css'

/** Today's plan, the same one as on the Planner page: what to do, in your order. Drag an assignment, exam, to-do or email in from its own list;
 *  it stays there too. An assignment or exam in here is a reference: its name and its tick belong to the plan. A to-do is the to-do itself. An email is your reply to it: ticked, the email is dealt with. */
export function AgendaPanel() {
  const { row } = useListMotion(), now = useNow(), dispatch = useDispatch(), { ui, setDoneOpen } = useUi()
  const { today, done } = planView(useSnapshot(), now, ui)
  const refs = today.map(t => t.ref), dep = useReorderKey(refs), hold = usePlanTick([...today, ...done])
  const [drag, setDrag] = useState<Ref | null>(null)
  const [over, setOver] = useState<{ before: string | null } | null>(null)
  const fresh = useFirstVisit(), date = planDate(now, ui.planDayStart)

  const put = (ref: Ref, before: string | null) => {
    const i = refs.indexOf(ref)
    if (before === ref || (i >= 0 && (refs[i + 1] ?? null) === before)) return // dropped where it was
    dispatch({ type: 'plan.put', ref, day: planDay(now, ui.planDayStart), before: before as Ref | null })
  }
  const add = (text: string) => {
    const id = uid()
    dispatch({ type: 'todo.add', todo: { id, text, status: 'todo', completedAt: null, sortOrder: 0, createdAt: new Date().toISOString(), source: 'manual' } })
    put(`todo:${id}`, null)
  }
  const rename = useRenamePlanned(), menu = useRowMenu()

  const stop = () => { setDrag(null); setOver(null); delete document.documentElement.dataset.plan }
  // The whole pane listens, so the space under the list counts as its end. What is dragged is only readable once it's dropped.
  const zone = {
    onDragOver: (e: DragEvent<HTMLElement>) => {
      if (!e.dataTransfer.types.includes(REF_TYPE)) return
      e.preventDefault(); e.dataTransfer.dropEffect = drag ? 'move' : 'copy'
      const before = dropSpot(e, refs); if (!over || over.before !== before) setOver({ before })
    },
    onDragLeave: (e: DragEvent<HTMLElement>) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null) },
    onDrop: (e: DragEvent<HTMLElement>) => { const ref = e.dataTransfer.getData(REF_TYPE); if (!ref) return; e.preventDefault(); put(ref as Ref, dropSpot(e, refs)); stop() },
  }
  const mark = (ref: Ref, i: number) => ref === drag ? 'dragging' : !over ? '' : over.before === ref ? 'over-up' : over.before === null && i === today.length - 1 ? 'over-down' : ''
  const keys = (e: KeyboardEvent, ref: Ref, i: number) => {
    const to = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : -1
    if (to < 0 || to >= refs.length) return
    e.preventDefault(); put(ref, (to < i ? refs[to] : refs[to + 1]) ?? null)
  }

  // n: its place in the plan. Without one it is in Done, where nothing says it rolled over.
  const task = (t: Planned, n?: string) => <TaskCheck {...(n ? rolled(t, fresh, date) : {})} text={taskName(t)} of={taskOf(t)} mark={n} done={hold.shown(t.ref, t.status) === 'completed'} onToggle={() => hold.toggle(t.ref)} onRename={text => rename(t, text)} />
  /** Where it comes from, and by when. */
  const from = (t: Planned) => t.kind !== 'todo' && <span className="ag-from">{t.kind === 'exam' ? 'Exam' : t.kind === 'email' ? 'Email' : 'Due'}{t.date && ` ${dueTag(dueDays(t.date, now))}`}</span>

  return (
    <Panel title="Today’s plan" grow className="agenda-panel">
      <div className={over && !drag ? 'ag-zone over' : 'ag-zone'} {...zone}>
        <div className="list-scroll">
          <ul>
            <AnimatePresence initial={false}>
              {today.map((t, i) => (
                <motion.li key={t.ref} data-ref={t.ref} layout layoutDependency={dep} className={`tr ag dr ${mark(t.ref, i)}`} {...row} onContextMenu={menu.planned(t.ref)}>
                  <div className="ri" draggable onDragEnd={stop} onDragStart={e => { e.dataTransfer.setData(REF_TYPE, t.ref); e.dataTransfer.setData('text/plain', taskName(t)); e.dataTransfer.effectAllowed = 'copyMove'; setDrag(t.ref) }}>
                    <button type="button" className="grip" title="Drag to change the order" aria-label={`Reorder ${taskName(t)}, use arrow keys`} onKeyDown={e => keys(e, t.ref, i)}><Grip /></button>
                    {task(t, String(i + 1))}
                    {from(t)}
                    <button type="button" className="ag-out" aria-label={`Take ${taskName(t)} out of the plan`} title="Take it out" onClick={() => dispatch({ type: 'plan.remove', ref: t.ref })}><Close size={12} /></button>
                  </div>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
          {!today.length && <p className="ag-none">{done.length ? 'That’s everything for today.' : 'Drag something here, or type it below.'}</p>}
          <DoneSection count={done.length} open={ui.doneOpen.agenda} onToggle={() => setDoneOpen('agenda', !ui.doneOpen.agenda)}>
            <AnimatePresence initial={false}>
              {done.map(t => <motion.li key={t.ref} className="tr" {...row} onContextMenu={menu.planned(t.ref)}><span className="gs" aria-hidden="true" />{task(t)}</motion.li>)}
            </AnimatePresence>
          </DoneSection>
        </div>
      </div>
      <AddTask id="add-agenda" label="Add to today’s plan" placeholder="New task" onAdd={add} />
    </Panel>
  )
}
