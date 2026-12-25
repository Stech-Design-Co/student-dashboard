import { createContext, useContext, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useIsPresent } from 'motion/react'
import { useDispatch, useSnapshot } from '../../data/DataProvider.tsx'
import { classNames, dayDiff } from '../../data/derive.ts'
import { uid } from '../../data/storage.ts'
import type { Assignment, Exam } from '../../data/types.ts'
import { addDays, isoLocal } from '../Calendar/dates.ts'
import { dateStr, local, timeStr } from '../Calendar/eventTime.ts'
import { UndoToast, type Undoable } from '../Calendar/UndoToast.tsx'
import { ComboField } from '../Fields/ComboField.tsx'
import { DateField } from '../Fields/DateField.tsx'
import { unread } from '../Fields/parse.ts'
import { TimeField } from '../Fields/TimeField.tsx'
import { Pencil, Plus } from '../icons.tsx'
import './lists.css'

export type Kind = 'assignment' | 'exam'
/** from: what had the focus, to go back to. */
interface Open { kind: Kind; id: string | null; from: HTMLElement }
interface Work { openWork: (kind: Kind, id?: string | null, from?: HTMLElement) => void; offerUndo: (u: Undoable) => void }

const WorkCtx = createContext<Work | null>(null)
export const useWork = (): Work => useContext(WorkCtx)!
const find = (q: string) => document.querySelector<HTMLElement>(q)

/** The one dialog that adds and changes assignments and exams, and the one Undo toast, whatever page is showing. */
export function WorkProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<Open | null>(null)
  const [undoable, setUndoable] = useState<Undoable | null>(null)
  const work = useMemo<Work>(() => ({ openWork: (kind, id = null, from = document.activeElement as HTMLElement) => setOpen({ kind, id, from }), offerUndo: setUndoable }), [])
  const undo = () => { undoable?.undo(); setUndoable(null) }
  useEffect(() => { // Ctrl/Cmd+Z, while the toast shows
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (!undoable || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z') return
      if (document.querySelector('dialog[open]') || t.isContentEditable || t.matches('input:not([type="checkbox"]), textarea, select')) return
      e.preventDefault(); undo()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })
  /** gone: where to carry on after a delete took the row or block away. */
  const close = (gone?: () => HTMLElement | null | undefined) => {
    const { kind, id, from } = open!
    setOpen(null)
    requestAnimationFrame(() => {
      const row = () => (id ? find(`[data-edit="${kind}:${id}"]`) : null), there = from.isConnected ? from : null
      const to = gone ? gone() : from.classList.contains('wf-edit') || !there ? row() ?? there : there
      ;(to ?? find(`[data-add="${kind}"]`) ?? find('.wk-scroll, .mo-grid'))?.focus({ preventScroll: true })
    })
  }
  return (
    <WorkCtx.Provider value={work}>
      {children}
      {open && <WorkForm {...open} onClose={close} />}
      <UndoToast what={undoable} onUndo={undo} onDone={() => setUndoable(null)} />
    </WorkCtx.Provider>
  )
}

/** Deleting an assignment or exam, from the form or a menu: it goes, and Undo brings it back. */
export function useDeleteWork() {
  const dispatch = useDispatch(), { offerUndo } = useWork()
  return (kind: Kind, item: Assignment | Exam) => {
    dispatch({ type: `${kind}.delete`, targetId: item.id })
    offerUndo({ did: 'Deleted', id: item.id, title: item.title, undo: () => dispatch(kind === 'exam' ? { type: 'exam.add', exam: item as Exam } : { type: 'assignment.add', assignment: item as Assignment }) })
  }
}

/** The round button in a panel's head. */
export function AddWork({ kind }: { kind: Kind }) {
  const { openWork } = useWork()
  return <button type="button" className="wf-btn wf-new" data-add={kind} aria-label={`Add ${kind}`} title={`Add ${kind}`} aria-haspopup="dialog" onClick={e => openWork(kind, null, e.currentTarget)}><Plus /></button>
}
/** The pencil at the end of a row. */
export function EditWork({ kind, id, name }: { kind: Kind; id: string; name: string }) {
  const { openWork } = useWork(), here = useIsPresent() // a row on its way out isn't one to go back to
  return <button type="button" className="wf-btn wf-edit" data-edit={here ? `${kind}:${id}` : undefined} aria-label={`Edit ${name}`} title="Edit" aria-haspopup="dialog" onClick={e => openWork(kind, id, e.currentTarget)}><Pencil /></button>
}

/** The fields as their inputs give them (Fields/parse.ts). start: the due time, or when an exam starts. */
interface Draft { title: string; course: string; date: string; start: string; end: string; room: string }
type Item = Assignment | Exam

function draftOf(kind: Kind, item?: Item): Draft {
  if (!item) return { title: '', course: '', date: '', start: kind === 'assignment' ? '23:59' : '', end: '', room: '' }
  const at = new Date('dueAt' in item ? item.dueAt : item.startsAt)
  return { title: item.title, course: item.course, date: dateStr(at), start: timeStr(at), end: 'endsAt' in item ? timeStr(new Date(item.endsAt)) : '', room: 'location' in item ? item.location ?? '' : '' }
}

const DAY_MS = 86_400_000
/** How many days after its start an exam ends. An end before the start can mean the night after, if it starts in the evening, ends at 12 AM or already did so. */
function daysOver(d: Draft, old?: Exam): number {
  const [from, to] = old ? [new Date(old.startsAt), new Date(old.endsAt)] : [], days = from && to ? dayDiff(from, to) : 0
  if (from && to && +to - +from > DAY_MS) return days
  return d.start && d.end && !unread(d.start) && !unread(d.end) && d.end <= d.start && (d.start >= '18:00' || d.end === '00:00' || days === 1) ? 1 : 0
}

/** What to save, or what's wrong in plain words and where. Times you didn't change keep their exact moment. */
function read(kind: Kind, d: Draft, item?: Item): { fields: Record<string, string | null> } | { error: string; at: keyof Draft } {
  const was = draftOf(kind, item), exam = kind === 'exam', title = d.title.trim(), course = d.course.trim()
  if (!title && (!item || item.title)) return { error: 'Give it a name.', at: 'title' }
  if (!course && (!item || item.course)) return { error: 'Which class is it for?', at: 'course' }
  const bad = (['date', 'start', 'end'] as const).find(k => unread(d[k]))
  if (bad) return { error: bad === 'date' ? 'Can’t read that date. Try 12/28 or Dec 28.' : 'Can’t read that time. Try 7:45 PM or 19:45.', at: bad }
  const missing = !d.date ? 'date' : !d.start ? 'start' : exam && !d.end ? 'end' : null
  if (missing) return { error: exam ? 'Fill in the date and both times.' : 'Fill in the date and time.', at: missing }
  if (d.date < '1970' || d.date >= '2100') return { error: 'Check the year.', at: 'date' }
  const skipped = 'That time doesn’t exist: the clocks skip ahead that day.'
  const start = local(d.date, d.start), moved = !item || d.date !== was.date || d.start !== was.start
  if (moved && timeStr(start) !== d.start) return { error: skipped, at: 'start' }
  const fields: Record<string, string | null> = {}
  if (!item || title !== item.title) fields.title = title
  if (!item || course !== item.course) fields.course = course
  if (!exam) {
    if (moved) fields.dueAt = isoLocal(start)
    return { fields }
  }
  const old = item as Exam | undefined, end = local(dateStr(addDays(local(d.date), daysOver(d, old))), d.end)
  const ends = !old || d.date !== was.date || d.end !== was.end || (moved && dateStr(end) !== dateStr(new Date(old.endsAt)))
  if (ends && timeStr(end) !== d.end) return { error: skipped, at: 'end' }
  if (moved) fields.startsAt = isoLocal(start)
  if (ends) fields.endsAt = isoLocal(end)
  if (Date.parse(fields.endsAt ?? old!.endsAt) <= Date.parse(fields.startsAt ?? old!.startsAt)) return { error: 'The end must be after the start.', at: 'end' }
  const room = d.room.trim() || null
  if (!old || room !== old.location) fields.location = room
  return { fields }
}

const minutes = (t: string) => (/^\d\d:\d\d$/.test(t) ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : NaN)
const clock = (m: number) => { const x = ((m % 1440) + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}` }

function WorkForm({ kind, id, from, onClose }: Open & { onClose: (gone?: () => HTMLElement | null | undefined) => void }) {
  const snapshot = useSnapshot(), dispatch = useDispatch(), removeWork = useDeleteWork()
  const list: Item[] = kind === 'exam' ? snapshot.exams : snapshot.assignments
  const item = id ? list.find(x => x.id === id) : undefined // the newest one: it may change while this is open
  const [opened] = useState(() => draftOf(kind, item))
  const [draft, setDraft] = useState(opened)
  const [wrong, setWrong] = useState<{ error: string; at?: keyof Draft } | null>(null)
  const box = useRef<HTMLDialogElement>(null), form = useRef<HTMLFormElement>(null), gone = useRef<() => HTMLElement | null | undefined>(undefined)
  const exam = kind === 'exam', noun = exam ? 'exam' : 'assignment'
  const courses = useMemo(() => classNames(snapshot), [snapshot])
  const lastStart = useRef(NaN) // the last start that could be read, while a new one is half typed
  const typed = (Object.keys(opened) as (keyof Draft)[]).filter(k => draft[k] !== opened[k])
  const input = (k: keyof Draft) => form.current?.querySelector<HTMLInputElement>(`[name="${k}"]`)
  useEffect(() => { box.current?.showModal(); input('title')?.focus() }, [])
  const shut = () => box.current?.close()

  const set = (k: keyof Draft, v: string) => {
    setWrong(null)
    setDraft(d => {
      const next = { ...d, [k]: v }
      if (k === 'start') { // moving the start moves the end along
        const was = Number.isNaN(minutes(d.start)) ? lastStart.current : minutes(d.start), by = minutes(v) - was
        if (Number.isNaN(by)) lastStart.current = was
        else if (!Number.isNaN(minutes(d.end))) next.end = clock(minutes(d.end) + by)
      }
      return next
    })
  }
  const save = (e: FormEvent) => {
    e.preventDefault()
    if (id && !typed.length) return shut()
    if (id && !item) return setWrong({ error: `This ${noun} has been deleted in the meantime.` })
    // Only what was typed counts; everything else is taken as it is now.
    const d = item ? { ...draftOf(kind, item), ...Object.fromEntries(typed.map(k => [k, draft[k]])) } : draft
    const result = read(kind, d, item)
    if ('error' in result) { setWrong(result); input(result.at)?.focus(); return }
    const fields = result.fields
    if (item) {
      if (Object.keys(fields).length) dispatch({ type: `${kind}.update`, targetId: item.id, patch: fields })
    } else if (exam) {
      dispatch({ type: 'exam.add', exam: { ...fields as unknown as Pick<Exam, 'title' | 'course' | 'startsAt' | 'endsAt' | 'location'>, id: uid(), status: 'todo', completedAt: null, source: 'manual' } })
    } else {
      // Until you have put the list in your own order, every place is 0 and it sorts by date.
      const sortOrder = snapshot.assignments.some(a => a.sortOrder !== 0) ? Math.max(...snapshot.assignments.map(a => a.sortOrder)) + 1 : 0
      dispatch({ type: 'assignment.add', assignment: { ...fields as unknown as Pick<Assignment, 'title' | 'course' | 'dueAt'>, id: uid(), status: 'todo', completedAt: null, sortOrder, source: 'manual' } })
    }
    shut()
  }
  const remove = () => {
    if (!item) return shut()
    const li = from.closest('li'), next = [li?.nextElementSibling, li?.previousElementSibling].map(l => l?.querySelector<HTMLElement>('[data-edit]')).find(Boolean)
    const near = from.closest('.panel')?.querySelector<HTMLElement>('[data-add], .wk-scroll, .mo-grid')
    gone.current = () => (next?.isConnected ? next : near?.isConnected ? near : null)
    removeWork(kind, item)
    shut()
  }

  const field = (k: keyof Draft, label: ReactNode, Field?: typeof DateField) => {
    const props = { id: `wf-in-${k}`, name: k, 'aria-invalid': wrong?.at === k || undefined, 'aria-describedby': wrong?.at === k ? 'wf-err' : undefined }
    return (
      <div className={`wf-field wf-${k}`}>
        <label htmlFor={props.id}>{label}</label>
        {Field ? <Field {...props} value={draft[k]} onChange={v => set(k, v)} />
          : k === 'course' ? <ComboField {...props} value={draft[k]} onChange={v => set(k, v)} options={courses} listLabel="Classes" />
          : <input {...props} className="gi" type="text" value={draft[k]} onChange={e => set(k, e.target.value)} autoComplete="off" />}
      </div>
    )
  }
  // An exam that is over already can be saved; it is only said.
  const over = exam && /^\d{4}-/.test(draft.date) && local(dateStr(addDays(local(draft.date), daysOver(draft, item as Exam | undefined))), Number.isNaN(minutes(draft.end)) ? '23:59' : draft.end) < new Date()
  return (
    <dialog ref={box} className="gl cal-float wf" aria-labelledby="wf-h" onClose={() => onClose(gone.current)}
      // A click beside the box closes it, unless that would throw away something typed. Not the third click of three on a row.
      onMouseDown={e => { if (e.target === e.currentTarget && !typed.length && e.detail < 3) shut() }}>
      <form ref={form} noValidate onSubmit={save}>
        <h2 id="wf-h">{id ? 'Edit' : 'New'} {noun}</h2>
        <div className="wf-in">
          {field('title', 'Name')}
          {field('course', 'Class')}
          <div className={exam ? 'wf-when three' : 'wf-when'}>
            {field('date', exam ? 'Date' : 'Due date', DateField)}
            {field('start', exam ? 'Starts' : 'Due time', TimeField)}
            {exam && field('end', <>Ends{daysOver(draft, item as Exam | undefined) === 1 && <small>next day</small>}</>, TimeField)}
          </div>
          {exam && field('room', <>Room <small>optional</small></>)}
          <div className={exam ? 'wf-say keep' : 'wf-say'}>
            <p id="wf-err" className="wf-err" role="alert">{wrong?.error}</p>
            <p className="wf-past" role="status">{!wrong && over ? 'This date has passed.' : ''}</p>
          </div>
        </div>
        <div className="wf-foot">
          {id && <button type="button" className="gb cp-btn danger" onClick={remove}>Delete</button>}
          <button type="button" className="gb cp-btn" onClick={shut}>Cancel</button>
          <button type="submit" className="gb cp-btn wf-save">{id ? 'Save' : 'Add'}</button>
        </div>
      </form>
    </dialog>
  )
}
