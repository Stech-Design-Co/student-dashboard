import { AnimatePresence, motion } from 'motion/react'
import { useMemo, useState } from 'react'
import { useDispatch, useNow, useSnapshot, useUi } from '../../data/DataProvider.tsx'
import { dueDays, fmtClock } from '../../data/derive.ts'
import { byWeek, planDay, plannedFor } from '../../data/plan.ts'
import type { Assignment, Ref } from '../../data/types.ts'
import { Check, Plus } from '../icons.tsx'
import { Drift } from '../Blueprint/Drift.tsx'
import { Panel } from '../Panel.tsx'
import { Segmented } from '../Segmented.tsx'
import { DueTag } from '../Lists/DueTag.tsx'
import { useListMotion } from '../Lists/listMotion.ts'
import { useHold } from '../Lists/useHold.ts'
import { useRowMenu } from '../Lists/RowMenu.tsx'
import { AddWork, EditWork, useWork } from '../Lists/WorkForm.tsx'
import { Act, fmtDay, matches, passTick, Search } from './parts.tsx'

type Show = 'open' | 'done' | 'all'

export function AssignmentsPage() {
  const { row: rowMotion } = useListMotion()
  const snapshot = useSnapshot(), { assignments } = snapshot, dispatch = useDispatch(), now = useNow()
  const { ui, setAssignmentsBy } = useUi(), by = ui.assignmentsBy
  const [show, setShow] = useState<Show>('open')
  const [course, setCourse] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const hold = useHold(assignments, (id, status) => { if (show !== 'all') passTick(id); dispatch({ type: 'assignment.setStatus', targetId: id, status }) })

  const courses = useMemo(() => [...new Set(assignments.map(a => a.course))].sort((a, b) => a.localeCompare(b)), [assignments])
  const only = course !== null && courses.includes(course) ? course : null // a class that's gone must not hide everything
  const found = assignments.filter(a => (show === 'all' || (a.status === 'completed') === (show === 'done')) && matches(q, a.title, a.course))
  const list = found.filter(a => only === null || a.course === only)
  const groups = by === 'week' ? byWeek(list, now, ui.weekStart)
    : courses.map(c => ({ key: c, name: c || 'No class', items: list.filter(a => a.course === c).sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt)) })).filter(g => g.items.length)
  // What was done last is the likeliest thing to look for among the done.
  if (show === 'done' && by === 'week') { groups.reverse(); for (const g of groups) g.items.reverse() }
  const planned = plannedFor(snapshot, now, ui)
  const menu = useRowMenu(), { openWork } = useWork()
  const reset = () => { setQ(''); setCourse(null); setShow('all') }

  const row = (a: Assignment) => {
    const ref: Ref = `assignment:${a.id}`, day = planned.get(ref)
    return (
      <motion.li key={a.id} data-row={a.id} className="row" {...rowMotion} onContextMenu={menu.work('assignment', a.id)}>
        <DueTag days={dueDays(a.dueAt, now)} done={hold.shown(a.id, a.status) === 'completed'} onToggle={() => hold.toggle(a.id)} name={a.title} onEdit={from => openWork('assignment', a.id, from)}>
          <span className="tx"><span className="t1">{a.title}</span><span className="t2">{by === 'week' && <span className="as-course">{a.course}</span>}<span className="as-due nb">{fmtDay(a.dueAt, now)}, {fmtClock(new Date(a.dueAt))}</span></span></span>
        </DueTag>
        <span className="acts">
          {a.status === 'todo' && (
            <Act act="plan" stays pressed={!!day} label={day ? `${a.title} is planned for ${day}. Take it out of the plan` : `Plan ${a.title} for today`}
              onClick={() => dispatch(day ? { type: 'plan.remove', ref } : { type: 'plan.put', ref, day: planDay(now, ui.planDayStart), before: null })}>
              {day ? <Check size={12} /> : <Plus size={12} />}{day === 'tomorrow' ? 'Tomorrow' : 'Today'}
            </Act>
          )}
        </span>
        <EditWork kind="assignment" id={a.id} name={a.title} />
      </motion.li>
    )
  }

  return (
    <Panel title="Assignments" grow className="pg-main" right={<div className="wf-head"><Segmented small ariaLabel="Group by" value={by} onChange={setAssignmentsBy} options={[{ id: 'week', label: 'By week', ariaLabel: 'By week' }, { id: 'class', label: 'By class', ariaLabel: 'By class' }]} /><AddWork kind="assignment" /></div>}>
      <div className="pg-tools">
        <Search value={q} onChange={setQ} label="Search assignments" />
        <Segmented small ariaLabel="Status" value={show} onChange={setShow} options={[{ id: 'open', label: 'Open', ariaLabel: 'Open' }, { id: 'done', label: 'Resolved', ariaLabel: 'Resolved' }, { id: 'all', label: 'All', ariaLabel: 'All' }]} />
        {courses.length > 1 && (
          <div className="pg-chips" role="group" aria-label="Class">
            {courses.map(c => (
              <button key={c} type="button" className={c === only ? 'act on' : 'act'} aria-pressed={c === only} onClick={() => setCourse(c === only ? null : c)}>
                <span>{c || 'No class'}</span><small>{found.filter(a => a.course === c).length}</small>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="list-scroll">
        {groups.map(g => (
          <section key={g.key} className="pg-group" aria-label={g.name}>
            <h3 className="h">{g.name} <span className="pg-n">{g.items.length}</span></h3>
            <ul><AnimatePresence initial={false}>{g.items.map(row)}</AnimatePresence></ul>
          </section>
        ))}
        {!list.length && (
          <p className="pg-none">
            {!assignments.length ? 'No assignments yet.' : q || only !== null ? 'Nothing matches.' : show === 'open' ? 'Nothing open. All resolved.' : 'Nothing resolved yet.'}
            {(q || only !== null) && <> <button type="button" className="data-note-link" onClick={reset}>Show all</button></>}
          </p>
        )}
        <Drift />
      </div>
    </Panel>
  )
}
