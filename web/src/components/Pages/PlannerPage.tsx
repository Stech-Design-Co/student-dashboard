import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react'
import { useDispatch, useNow, useSnapshot, useUi } from '../../data/DataProvider.tsx'
import { dayDiff, dueClass, dueDays, dueTag, fmtShortDate } from '../../data/derive.ts'
import { dayKey, dayWords, fmtMinutes, noon, planDate, planDay, planView, type Kind, type Planned, type Task } from '../../data/plan.ts'
import { useFirstVisit } from '../../data/planVisit.ts'
import { uid } from '../../data/storage.ts'
import type { Ref } from '../../data/types.ts'
import { ChevronLeft, ChevronRight, Close, Grip, Plus } from '../icons.tsx'
import { Drift } from '../Blueprint/Drift.tsx'
import { SelectField } from '../Fields/SelectField.tsx'
import { Panel } from '../Panel.tsx'
import { Segmented } from '../Segmented.tsx'
import { DoneSection } from '../Lists/DoneSection.tsx'
import { DueTag } from '../Lists/DueTag.tsx'
import { useListMotion, useReorderKey } from '../Lists/listMotion.ts'
import { rolled } from '../Lists/Rolled.tsx'
import { AddTask } from '../Lists/AddTask.tsx'
import { dropSpot } from '../Lists/useReorder.ts'
import { Act, matches, passTick, Search, taskInfo, taskName, taskOf, usePlanTick, useRenamePlanned } from './parts.tsx'
import { useRowMenu } from '../Lists/RowMenu.tsx'
import { NameField } from '../Lists/TaskCheck.tsx'
import { PastLists, usePastDay } from './PastDay.tsx'
import './planner.css'

type ListId = 'today' | 'later' | 'pick'
const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240]
const KINDS: { id: Kind; name: string }[] = [{ id: 'assignment', name: 'Assignments' }, { id: 'exam', name: 'Exams' }, { id: 'todo', name: 'To-dos' }]
/** Per kind while all kinds are shown, so the to-dos aren't below 80 assignments. */
const SOME = 8
/** What can be in "Pick from". An email is there only once the plan has cleared it, so it has no filter of its own. */
const GROUPS: { id: Kind; name: string }[] = [...KINDS, { id: 'email', name: 'Emails' }]
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const longDate = (day: string) => noon(day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })

export function PlannerPage() {
  const { row: rowMotion } = useListMotion()
  const snapshot = useSnapshot(), dispatch = useDispatch(), now = useNow()
  const { ui, setDoneOpen } = useUi()
  const view = useMemo(() => planView(snapshot, now, ui), [snapshot, now, ui])
  const dayOf = (list: 'today' | 'later') => planDay(now, ui.planDayStart, list === 'today' ? 0 : 1)
  const [drag, setDrag] = useState<Ref | null>(null)
  const [over, setOver] = useState<{ list: ListId; before: Ref | null } | null>(null)
  const [said, setSaid] = useState('')
  /** On a past day the list it went to isn't in sight, so the head says it. */
  const [added, setAdded] = useState(0)
  useEffect(() => { if (!added) return; const t = setTimeout(() => setAdded(0), 2500); return () => clearTimeout(t) }, [added])
  const [kind, setKind] = useState<Kind | 'all'>('all')
  const [q, setQ] = useState('')
  const dep = useReorderKey(view.today.map(t => t.ref)), depLater = useReorderKey(view.later.map(t => t.ref))
  const fresh = useFirstVisit(), date = planDate(now, ui.planDayStart), todayKey = dayKey(date)
  // The day on show: null is today. A date, so it stays the same day when a new one begins.
  const [picked, setPicked] = useState<string | null>(null), back = useRef<HTMLButtonElement>(null)
  const day = picked && picked < todayKey ? picked : null, past = usePastDay(day, dayKey(date, -1))
  const dayName = (d: string | null) => (d ? capital(dayWords(dayDiff(noon(d), noon(todayKey)), date)) : 'Today')
  const firstDay = past.since ? planDay(new Date(past.since), ui.planDayStart) : null
  const atStart = past.since === null || (firstDay !== null && (day ?? todayKey) <= firstDay)
  const show = (to: string | null) => {
    const d = to && to < todayKey ? to : null
    setPicked(d); setRenaming(null); setSaid(d ? `${dayName(d)}, ${longDate(d)}` : 'Today')
  }

  const everything = [...view.today, ...view.later, ...view.done, ...view.pick]
  const nameOf = (ref: Ref) => { const t = everything.find(x => x.ref === ref); return t ? taskName(t) : '' }
  const hold = usePlanTick([...view.today, ...view.later, ...view.done], passTick)
  // Renaming, from the menu or F2 on the row.
  const menu = useRowMenu(), renamePlanned = useRenamePlanned()
  const [renaming, setRenaming] = useState<Ref | null>(null)
  const f2 = (ref: Ref) => (e: KeyboardEvent<HTMLElement>) => { if (e.key === 'F2') { e.preventDefault(); setRenaming(ref) } }
  const named = (t: Task, save: (text: string) => void, after?: ReactNode) => renaming !== t.ref ? <span className="t1">{taskName(t)}{after}</span>
    : <NameField text={taskName(t)} onRename={save} onEnd={back => { setRenaming(null); if (back) requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-ref="${t.ref}"] :is(input, button), [data-row="${t.ref}"] input`)?.focus()) }} />

  const place = (ref: Ref, list: ListId, before: Ref | null = null) => {
    const here = list === 'pick' ? [] : view[list], i = here.findIndex(t => t.ref === ref)
    if (before === ref || (i >= 0 && (here[i + 1]?.ref ?? null) === before)) return // dropped where it was
    if (list !== 'pick') dispatch({ type: 'plan.put', ref, day: dayOf(list), before })
    else if (!view.pick.some(t => t.ref === ref)) dispatch({ type: 'plan.remove', ref })
    if (day && list === 'today') setAdded(n => n + 1)
    setSaid(`${nameOf(ref)}: ${list === 'pick' ? 'out of the plan' : list === 'today' ? 'planned for today' : 'moved to tomorrow'}`)
  }

  /** A new to-do, straight into today. It's an ordinary to-do, so Home has it too. */
  const add = (text: string) => {
    const id = uid()
    dispatch({ type: 'todo.add', todo: { id, text, status: 'todo', completedAt: null, sortOrder: 0, createdAt: new Date().toISOString(), source: 'manual' } })
    dispatch({ type: 'plan.put', ref: `todo:${id}`, day: dayOf('today'), before: null })
    setSaid(`${text}: planned for today`)
  }

  // Dragging. The lists listen, not the rows, so the space under a list counts as its end.
  const stop = () => { setDrag(null); setOver(null) }
  const zone = (list: ListId, items: Task[]) => ({
    onDragOver: (e: DragEvent<HTMLElement>) => {
      if (!drag) return
      e.preventDefault()
      const before = dropSpot(e, items.map(t => t.ref))
      if (over?.list !== list || over.before !== before) setOver({ list, before })
    },
    onDragLeave: (e: DragEvent<HTMLElement>) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(o => (o?.list === list ? null : o)) },
    // From the drop itself, not from `over`: a quick drop comes before the last hover is drawn.
    onDrop: (e: DragEvent<HTMLElement>) => { e.preventDefault(); if (drag) place(drag, list, dropSpot(e, items.map(t => t.ref))); stop() },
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
    const name = taskName(t), first = list === 'today' && i === 0, over = rolled(t, fresh, date)
    const keys = (e: KeyboardEvent) => {
      const to = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : -1
      if (to < 0 || to >= items.length) return
      e.preventDefault()
      dispatch({ type: 'plan.put', ref: t.ref, day: dayOf(list), before: (to < i ? items[to] : items[to + 1])?.ref ?? null })
      setSaid(`${name}: ${to + 1} of ${items.length}`)
    }
    return (
      <motion.li key={t.ref} data-ref={t.ref} data-row={t.ref} layout layoutDependency={list === 'today' ? dep : depLater} className={`row dr ${mark(list, items, i)}${first ? ' first' : ''}`} {...rowMotion} onContextMenu={menu.planned(t.ref)} onKeyDown={f2(t.ref)}>
        <div className="ri" {...(renaming !== t.ref && dragProps(t))}>
          <button type="button" className="grip" aria-label={`Move ${name}, use arrow keys`} onKeyDown={keys}><Grip /></button>
          {tick(t, <>
            {first && <span className="t2 pl-first">First up</span>}
            {named(t, text => renamePlanned(t, text), over.after)}<span className="t2">{taskInfo(t, now, taskOf(t))}{over.under}</span>
          </>)}
          <span className="acts">
            <SelectField className={t.minutes ? 'act' : 'act none'} label={`Rough length of ${name}`} value={String(t.minutes ?? '')} onChange={v => dispatch({ type: 'plan.length', ref: t.ref, minutes: Number(v) || null })}
              options={[{ value: '', label: 'Length' }, ...[...new Set([...LENGTHS, ...(t.minutes ? [t.minutes] : [])])].sort((a, b) => a - b).map(n => ({ value: String(n), label: fmtMinutes(n) }))]} />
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

  /** Why something the plan cleared is here again. */
  const was = (ago: number | undefined) => (ago === undefined ? '' : `was planned for ${dayWords(ago, date)}`)
  const second = (t: Task & { was?: number }) => capital([t.kind === 'todo' ? '' : taskInfo(t, now), was(t.was)].filter(Boolean).join(' · '))

  const found = view.pick.filter(t => (kind === 'all' || t.kind === kind) && matches(q, t.title, t.course))
  const short = kind === 'all' && !q

  return (
    <>
      <Panel grow className="pg-main" right={
        <div className="pl-head">
          <h2 className="h">{dayName(day)}</h2>
          <span className="pl-date">{longDate(day ?? todayKey)}</span>
          <div className="pl-right">
            {day ? <>
              {added > 0 ? <span className="t2">Added to today</span> : past.done.length + past.left.length > 0 && <span className="t2">{past.done.length} of {past.done.length + past.left.length} resolved</span>}
              <button type="button" className="pl-back" aria-label="Back to today" onClick={() => { show(null); back.current?.focus() }}>[ Back to today ]</button>
            </> : view.today.length > 0 && <span className="t2">{total}</span>}
            <span className="pl-nav">
              <button ref={back} type="button" className="gb ic" data-again aria-label="Previous day" aria-disabled={atStart}
                title={!atStart ? undefined : firstDay ? `History starts ${fmtShortDate(noon(firstDay).toISOString())}, so there’s nothing earlier` : 'Past days will be here from tomorrow'}
                onClick={() => { if (!atStart) show(dayKey(noon(day ?? todayKey), -1)) }}><ChevronLeft /></button>
              <button type="button" className="gb ic" data-again aria-label="Next day" aria-disabled={!day} onClick={() => { if (day) show(dayKey(noon(day), 1)) }}><ChevronRight /></button>
            </span>
          </div>
        </div>
      }>
        {day ? (
          <div key={day} className="list-scroll">
            {past.note ? <p className="pg-none">{past.note}</p> : <PastLists day={day} done={past.done} left={past.left} />}
            <Drift />
          </div>
        ) : <>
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
            {view.done.map(t => <li key={t.ref} data-row={t.ref} className="row" onContextMenu={menu.planned(t.ref)} onKeyDown={f2(t.ref)}><span className="gs" aria-hidden="true" />{tick(t, <>{named(t, text => renamePlanned(t, text))}<span className="t2">{taskInfo(t, now, taskOf(t))}</span></>)}</li>)}
          </DoneSection>
          <Drift />
        </div>
        <AddTask id="plan-task" label="Add a to-do for today" placeholder="New to-do for today" onAdd={add} />
        </>}
      </Panel>
      <Panel title="Pick from" grow className="pg-side">
        <div className="pg-tools">
          <Search value={q} onChange={setQ} label="Search" />
          <Segmented small ariaLabel="Show" value={kind} onChange={setKind} options={[{ id: 'all', label: 'All', ariaLabel: 'All' }, ...KINDS.map(k => ({ id: k.id, label: k.name, ariaLabel: k.name }))]} />
        </div>
        <div className={over?.list === 'pick' ? 'list-scroll over' : 'list-scroll'} {...zone('pick', [])}>
          {GROUPS.map(k => {
            const all = found.filter(t => t.kind === k.id), list = short && k.id !== 'email' ? all.slice(0, SOME) : all
            return all.length > 0 && (
              <section key={k.id} className="pg-group" aria-label={k.name}>
                {kind === 'all' && <h3 className="h">{k.name}</h3>}
                <ul>
                  {list.map(t => (
                    <li key={t.ref} data-ref={t.ref} className={t.ref === drag ? 'row dr dragging' : 'row dr'} onContextMenu={t.kind === 'todo' ? menu.todo(t.id) : t.kind !== 'email' ? menu.work(t.kind, t.id) : undefined} onKeyDown={t.kind === 'todo' ? f2(t.ref) : undefined}>
                      <div className="ri" {...(renaming !== t.ref && dragProps(t))}>
                        {t.date ? <span className={`tg ${dueClass(dueDays(t.date, now))}`}>{dueTag(dueDays(t.date, now))}</span> : <span className="tg" />}
                        <span className="tx">{named(t, text => dispatch({ type: 'todo.rename', targetId: t.id, text }))}{second(t) && <span className="t2">{second(t)}</span>}</span>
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
