import { AnimatePresence, motion } from 'motion/react'
import { useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react'
import { useDispatch, useNow, useSnapshot, useUi } from '../../data/DataProvider.tsx'
import { dueClass, dueDays, dueTag } from '../../data/derive.ts'
import { dayKey, fmtMinutes, planView, type Kind, type Planned, type Task } from '../../data/plan.ts'
import { uid } from '../../data/storage.ts'
import type { Ref } from '../../data/types.ts'
import { Close, Grip, Plus } from '../icons.tsx'
import { Drift } from '../Blueprint/Drift.tsx'
import { Panel } from '../Panel.tsx'
import { IconButton, Segmented } from '../Segmented.tsx'
import { DoneSection } from '../Lists/DoneSection.tsx'
import { DueTag } from '../Lists/DueTag.tsx'
import { useListMotion, useReorderKey } from '../Lists/listMotion.ts'
import { useHold } from '../Lists/useHold.ts'
import { Act, matches, passTick, Search, taskInfo, taskName } from './parts.tsx'

type ListId = 'today' | 'later' | 'pick'
const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240]
const KINDS: { id: Kind; name: string }[] = [{ id: 'assignment', name: 'Assignments' }, { id: 'exam', name: 'Exams' }, { id: 'todo', name: 'To-dos' }]
/** Per kind while all kinds are shown, so the to-dos aren't below 80 assignments. */
const SOME = 8

const since = (t: Planned, now: Date): string => {
  if (!t.daysLeft) return ''
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - t.daysLeft)
  return ` · from ${t.daysLeft === 1 ? 'yesterday' : t.daysLeft < 7 ? d.toLocaleDateString(undefined, { weekday: 'long' }) : 'earlier'}`
}

export function PlannerPage() {
  const { row: rowMotion } = useListMotion()
  const snapshot = useSnapshot(), dispatch = useDispatch(), now = useNow()
  const { ui, setDoneOpen } = useUi()
  const view = useMemo(() => planView(snapshot, now), [snapshot, now])
  const [drag, setDrag] = useState<Ref | null>(null)
  const [over, setOver] = useState<{ list: ListId; before: Ref | null } | null>(null)
  const [said, setSaid] = useState('')
  const [kind, setKind] = useState<Kind | 'all'>('all')
  const [q, setQ] = useState('')
  const [draft, setDraft] = useState(''), field = useRef<HTMLInputElement>(null)
  const dep = useReorderKey(view.today.map(t => t.ref)), depLater = useReorderKey(view.later.map(t => t.ref))

  const everything = [...view.today, ...view.later, ...view.done, ...view.pick]
  const nameOf = (ref: Ref) => { const t = everything.find(x => x.ref === ref); return t ? taskName(t) : '' }
  const hold = useHold(everything.map(t => ({ id: t.ref, status: t.status })), (ref, status) => {
    const t = everything.find(x => x.ref === ref); if (!t) return
    passTick(ref)
    // Ticking an exam here means the studying is done, not the exam.
    if (t.kind === 'exam') {
      dispatch({ type: 'plan.setDone', ref: t.ref, done: status === 'completed' })
      // Done here because the exam itself was marked done on Home: reopen that too, or the tick can't come off.
      if (status === 'todo' && snapshot.exams.some(e => e.id === t.id && e.status === 'completed')) dispatch({ type: 'exam.setStatus', targetId: t.id, status })
    }
    else dispatch({ type: `${t.kind}.setStatus`, targetId: t.id, status })
  })

  const place = (ref: Ref, list: ListId, before: Ref | null = null) => {
    const here = list === 'pick' ? [] : view[list], i = here.findIndex(t => t.ref === ref)
    if (before === ref || (i >= 0 && (here[i + 1]?.ref ?? null) === before)) return // dropped where it was
    if (list !== 'pick') dispatch({ type: 'plan.put', ref, day: dayKey(now, list === 'today' ? 0 : 1), before })
    else if (!view.pick.some(t => t.ref === ref)) dispatch({ type: 'plan.remove', ref })
    setSaid(`${nameOf(ref)}: ${list === 'pick' ? 'out of the plan' : list === 'today' ? 'planned for today' : 'moved to tomorrow'}`)
  }

  /** A new to-do, straight into today. It's an ordinary to-do, so Home has it too. */
  const add = () => {
    const text = draft.trim(), id = uid(); if (!text) return
    dispatch({ type: 'todo.add', todo: { id, text, status: 'todo', completedAt: null, sortOrder: 0, createdAt: new Date().toISOString(), source: 'manual' } })
    dispatch({ type: 'plan.put', ref: `todo:${id}`, day: dayKey(now), before: null })
    setDraft(''); setSaid(`${text}: planned for today`); field.current?.focus()
  }

  // Dragging. The lists listen, not the rows, so the space under a list counts as its end.
  const stop = () => { setDrag(null); setOver(null) }
  /** The row a drop here would land above; null for the end. */
  const spot = (e: DragEvent<HTMLElement>, items: Task[]): Ref | null => {
    const li = (e.target as Element).closest<HTMLElement>('li[data-ref]'), i = li ? items.findIndex(t => t.ref === li.dataset.ref) : -1
    if (!li || i < 0) return null
    const b = li.getBoundingClientRect()
    return items[e.clientY < b.top + b.height / 2 ? i : i + 1]?.ref ?? null
  }
  const zone = (list: ListId, items: Task[]) => ({
    onDragOver: (e: DragEvent<HTMLElement>) => {
      if (!drag) return
      e.preventDefault()
      const before = spot(e, items)
      if (over?.list !== list || over.before !== before) setOver({ list, before })
    },
    onDragLeave: (e: DragEvent<HTMLElement>) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(o => (o?.list === list ? null : o)) },
    // From the drop itself, not from `over`: a quick drop comes before the last hover is drawn.
    onDrop: (e: DragEvent<HTMLElement>) => { e.preventDefault(); if (drag) place(drag, list, spot(e, items)); stop() },
  })
  const dragProps = (t: Task) => ({
    draggable: true, onDragEnd: stop,
    onDragStart: (e: DragEvent) => { try { e.dataTransfer.setData('text/plain', taskName(t)); e.dataTransfer.effectAllowed = 'move' } catch { /* older engines */ } setDrag(t.ref) },
  })
  const mark = (list: ListId, items: Task[], i: number): string => {
    if (items[i].ref === drag) return 'dragging'
    if (over?.list !== list || list === 'pick') return ''
    return over.before === items[i].ref ? 'over-up' : over.before === null && i === items.length - 1 ? 'over-down' : ''
  }

  const planned = (list: 'today' | 'later', items: Planned[], t: Planned, i: number) => {
    const name = taskName(t), first = list === 'today' && i === 0
    const keys = (e: KeyboardEvent) => {
      const to = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : -1
      if (to < 0 || to >= items.length) return
      e.preventDefault()
      dispatch({ type: 'plan.put', ref: t.ref, day: dayKey(now, list === 'today' ? 0 : 1), before: (to < i ? items[to] : items[to + 1])?.ref ?? null })
      setSaid(`${name}: ${to + 1} of ${items.length}`)
    }
    return (
      <motion.li key={t.ref} data-ref={t.ref} data-row={t.ref} layout layoutDependency={list === 'today' ? dep : depLater} className={`row dr ${mark(list, items, i)}${first ? ' first' : ''}`} {...rowMotion}>
        <div className="ri" {...dragProps(t)}>
          <button type="button" className="grip" aria-label={`Move ${name}, use arrow keys`} onKeyDown={keys}><Grip /></button>
          {tick(t, <>
            {first && <span className="t2 pl-first">First up</span>}
            <span className="t1">{name}</span><span className="t2">{taskInfo(t, now)}{since(t, now)}</span>
          </>)}
          <span className="acts">
            <select className={t.minutes ? 'act' : 'act none'} aria-label={`Rough length of ${name}`} value={t.minutes ?? ''} onChange={e => dispatch({ type: 'plan.length', ref: t.ref, minutes: Number(e.target.value) || null })}>
              <option value="">Length</option>
              {[...new Set([...LENGTHS, ...(t.minutes ? [t.minutes] : [])])].sort((a, b) => a - b).map(n => <option key={n} value={n}>{fmtMinutes(n)}</option>)}
            </select>
            {list === 'today' ? <Act act="tomorrow" label={`Move ${name} to tomorrow`} onClick={() => place(t.ref, 'later')}>Tomorrow</Act>
              : <Act act="today" label={`Move ${name} to today`} onClick={() => place(t.ref, 'today')}>Today</Act>}
            <Act act="out" label={`Take ${name} out of the plan`} onClick={() => place(t.ref, 'pick')}><Close /></Act>
          </span>
        </div>
      </motion.li>
    )
  }
  const tick = (t: Task, text: ReactNode) =>
    <DueTag days={t.date ? dueDays(t.date, now) : null} done={hold.shown(t.ref, t.status) === 'completed'} onToggle={() => hold.toggle(t.ref)} name={taskName(t)}><span className="tx">{text}</span></DueTag>

  const timed = view.today.filter(t => t.minutes), sum = timed.reduce((n, t) => n + t.minutes!, 0)
  const total = `${view.today.length} ${view.today.length === 1 ? 'thing' : 'things'}${sum ? `, ${timed.length === view.today.length ? 'about' : 'at least'} ${fmtMinutes(sum)}` : ''}`

  const found = view.pick.filter(t => (kind === 'all' || t.kind === kind) && matches(q, t.title, t.course))
  const short = kind === 'all' && !q

  return (
    <>
      <Panel title="Today" grow className="pg-main" right={view.today.length > 0 && <span className="t2">{total}</span>}>
        <div className="list-scroll">
          <div className={over?.list === 'today' ? 'pl-zone over' : 'pl-zone'} {...zone('today', view.today)}>
            <ul><AnimatePresence initial={false}>{view.today.map((t, i) => planned('today', view.today, t, i))}</AnimatePresence></ul>
            {!view.today.length && <p className="pg-none">{view.done.length ? 'That’s everything for today.' : 'Nothing planned yet. Drag something here, or press Today next to it.'}</p>}
          </div>
          <div className={over?.list === 'later' ? 'pl-zone later over' : 'pl-zone later'} {...zone('later', view.later)}>
            <h2 className="h">Tomorrow</h2>
            <ul><AnimatePresence initial={false}>{view.later.map((t, i) => planned('later', view.later, t, i))}</AnimatePresence></ul>
            {!view.later.length && <p className="pg-none">Nothing yet.</p>}
          </div>
          <DoneSection count={view.done.length} open={ui.doneOpen.planner} onToggle={() => setDoneOpen('planner', !ui.doneOpen.planner)}>
            {view.done.map(t => <li key={t.ref} data-row={t.ref} className="row"><span className="gs" aria-hidden="true" />{tick(t, <><span className="t1">{taskName(t)}</span><span className="t2">{taskInfo(t, now)}</span></>)}</li>)}
          </DoneSection>
          <Drift />
        </div>
        <div className="add">
          <label htmlFor="plan-task">Add a to-do for today</label>
          <div className="fields">
            <input id="plan-task" ref={field} type="text" className="gi" placeholder="New to-do for today" value={draft}
              onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) add() }} />
            <IconButton label="Add to-do for today" accent onClick={add}><Plus /></IconButton>
          </div>
        </div>
      </Panel>
      <Panel title="Pick from" grow className="pg-side">
        <div className="pg-tools">
          <Search value={q} onChange={setQ} label="Search" />
          <Segmented small ariaLabel="Show" value={kind} onChange={setKind} options={[{ id: 'all', label: 'All', ariaLabel: 'All' }, ...KINDS.map(k => ({ id: k.id, label: k.name, ariaLabel: k.name }))]} />
        </div>
        <div className={over?.list === 'pick' ? 'list-scroll over' : 'list-scroll'} {...zone('pick', [])}>
          {KINDS.map(k => {
            const all = found.filter(t => t.kind === k.id), list = short ? all.slice(0, SOME) : all
            return all.length > 0 && (
              <section key={k.id} className="pg-group" aria-label={k.name}>
                {kind === 'all' && <h3 className="h">{k.name}</h3>}
                <ul>
                  {list.map(t => (
                    <li key={t.ref} data-ref={t.ref} className={t.ref === drag ? 'row dr dragging' : 'row dr'}>
                      <div className="ri" {...dragProps(t)}>
                        {t.date ? <span className={`tg ${dueClass(dueDays(t.date, now))}`}>{dueTag(dueDays(t.date, now))}</span> : <span className="tg" />}
                        <span className="tx"><span className="t1">{t.title}</span>{t.kind !== 'todo' && <span className="t2">{taskInfo(t, now)}</span>}</span>
                        <span className="acts"><Act act="plan" label={`Plan ${taskName(t)} for today`} onClick={() => place(t.ref, 'today')}><Plus size={12} />Today</Act></span>
                      </div>
                    </li>
                  ))}
                </ul>
                {all.length > list.length && <button type="button" className="act pl-more" onClick={() => setKind(k.id)}>{all.length - list.length} more</button>}
              </section>
            )
          })}
          {!found.length && <p className="pg-none">{q ? `Nothing matches “${q}”.` : view.today.length + view.later.length ? 'Everything is in your plan.' : 'Nothing to plan.'}</p>}
          <Drift />
        </div>
      </Panel>
      <p className="sr-only" role="status">{said}</p>
    </>
  )
}
