import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { motion, useIsPresent } from 'motion/react'
import type { CalendarItem } from '../../data/derive.ts'
import { fmtClock, fmtTimeRange } from '../../data/derive.ts'
import type { CalendarEvent, EventPatch, Snapshot } from '../../data/types.ts'
import { useDispatch } from '../../data/DataProvider.tsx'
import { useMotion } from '../../motion.ts'
import { DateField } from '../Fields/DateField.tsx'
import { unread } from '../Fields/parse.ts'
import { TimeField } from '../Fields/TimeField.tsx'
import { ChevronDown, Check } from '../icons.tsx'
import { addDays, longDay, sameDay, shortDay } from './dates.ts'
import { editDraft, readDraft, toDraft, type TimeDraft } from './eventTime.ts'

const GAP = 8, EDGE = 12

/** Keep a floating box beside its anchor (or at a point), flipped and clamped to the viewport.
 *  Writes left/top straight to the DOM on scroll/resize, so nothing re-renders while scrolling. */
function useFloating(box: RefObject<HTMLDivElement | null>, anchor: HTMLElement | null, point?: { x: number; y: number }) {
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const place = () => {
      const w = el.offsetWidth, h = el.offsetHeight, vw = innerWidth, vh = innerHeight
      const clampX = (x: number) => Math.max(EDGE, Math.min(x, vw - w - EDGE))
      const clampY = (y: number) => Math.max(EDGE, Math.min(y, vh - h - EDGE))
      let x: number, y: number
      if (point) { x = point.x + w + EDGE > vw ? point.x - w : point.x; y = point.y + h + EDGE > vh ? point.y - h : point.y }
      else if (anchor) {
        const r = anchor.getBoundingClientRect()
        if (r.right + GAP + w <= vw - EDGE) { x = r.right + GAP; y = r.top }
        else if (r.left - GAP - w >= EDGE) { x = r.left - GAP - w; y = r.top }
        else { x = r.left + (r.width - w) / 2; y = r.bottom + GAP + h <= vh - EDGE ? r.bottom + GAP : r.top - GAP - h }
      } else return
      el.style.left = `${Math.round(clampX(x))}px`; el.style.top = `${Math.round(clampY(y))}px`
    }
    place()
    const ro = new ResizeObserver(place); ro.observe(el)
    addEventListener('scroll', place, true); addEventListener('resize', place)
    return () => { ro.disconnect(); removeEventListener('scroll', place, true); removeEventListener('resize', place) }
  }, [box, anchor, point])
}

/** Glass that fades in with a 2px rise. No transform: the rise is margin-top, so backdrop-filter stays live every frame. */
function Floating({ boxRef, className, label, children, onKeyDown }: { boxRef: RefObject<HTMLDivElement | null>; className: string; label: string; children: ReactNode; onKeyDown?: (e: React.KeyboardEvent) => void }) {
  const m = useMotion()
  return createPortal(
    <motion.div ref={boxRef} className={`gl cal-float ${className}`} role="dialog" aria-label={label} tabIndex={-1}
      initial={{ opacity: 0, marginTop: 2 }} animate={{ opacity: 1, marginTop: 0, transition: m.swap.enter }}
      exit={{ opacity: 0, marginTop: 0, transition: m.swap.exit }} onKeyDown={onKeyDown}>
      {children}
    </motion.div>,
    document.body,
  )
}

function whenText(item: CalendarItem, s: Snapshot): string[] {
  const ev = item.eventId ? s.events.find(e => e.id === item.eventId) : undefined
  if (ev?.allDay) {
    const a = new Date(ev.startsAt), last = addDays(new Date(ev.endsAt), -1)
    return [sameDay(a, last) || last < a ? longDay(a) : `${shortDay(a)} – ${shortDay(last)}`, 'All day']
  }
  if (item.kind === 'assignment') {
    const a = s.assignments.find(x => x.id === item.id)
    const due = a ? new Date(a.dueAt) : item.startsAt
    return [longDay(due), `Due ${fmtClock(due)}`]
  }
  const a = ev ? new Date(ev.startsAt) : item.startsAt, b = ev ? new Date(ev.endsAt) : item.endsAt
  if (sameDay(a, b) || (b.getHours() === 0 && b.getMinutes() === 0 && sameDay(addDays(a, 1), b))) return [longDay(a), fmtTimeRange(a, b)]
  return [`${shortDay(a)}, ${fmtClock(a)} –`, `${shortDay(b)}, ${fmtClock(b)}`]
}

export interface PopoverProps {
  item: CalendarItem; snapshot: Snapshot; anchor: HTMLElement; fresh: boolean
  onDuplicate: () => void; onDelete: () => void
  onTime: (id: string, patch: EventPatch) => void
  /** Assignments and exams are changed in their own dialog. */
  onEdit: () => void
}

/** Start, end and all-day. Like the title, a change that's valid is saved when the pop-up closes; Cancel and Esc drop it. */
function TimeForm({ ev, onSave, onClose }: { ev: CalendarEvent; onSave: (patch: EventPatch) => void; onClose: () => void }) {
  const [opened] = useState(ev) // the event may change underneath; only what's typed here counts as a change
  const [draft, setDraft] = useState(() => toDraft(opened))
  const [tried, setTried] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const [typing, setTyping] = useState(false)
  const result = readDraft(draft, opened)
  // A half-typed date or time isn't wrong yet: that is said once you leave it, or press Save.
  const half = typing && !tried && [draft.startDate, draft.startTime, draft.endDate, draft.endTime].some(unread)
  const error = 'error' in result && !half ? result.error : ''
  const set = (patch: Partial<TimeDraft>) => { setTyping(true); setDraft(d => editDraft(d, patch)) }
  const live = useRef({ result, onSave, done: false }); live.current.result = result; live.current.onSave = onSave
  useEffect(() => {
    form.current?.querySelector<HTMLElement>('input:not([type=checkbox])')?.focus({ preventScroll: true })
  }, [])
  const here = useIsPresent()
  useEffect(() => { // the pop-up starts closing: save now, not when its fade ends
    const now = live.current
    if (here || now.done) return
    now.done = true
    if ('patch' in now.result && now.result.patch) now.onSave(now.result.patch)
  }, [here])
  const close = () => { live.current.done = true; onClose() }
  const field = (k: 'startDate' | 'startTime' | 'endDate' | 'endTime', Field: typeof DateField, label: string) =>
    <Field aria-label={label} aria-describedby="cp-time-err" value={draft[k]} onChange={v => set({ [k]: v })} />
  return (
    <form ref={form} className="cp-time" aria-label="Change time" noValidate onBlur={() => setTyping(false)}
      onSubmit={e => { e.preventDefault(); setTried(true); if ('error' in result) return; if (result.patch) onSave(result.patch); close() }}
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); close() } }}>
      <label className="cp-allday"><input type="checkbox" checked={draft.allDay} onChange={e => set({ allDay: e.target.checked })} /> All day</label>
      <div className="cp-trow"><span aria-hidden="true">{draft.allDay ? 'First day' : 'Starts'}</span>{field('startDate', DateField, 'Start date')}{!draft.allDay && field('startTime', TimeField, 'Start time')}</div>
      <div className="cp-trow"><span aria-hidden="true">{draft.allDay ? 'Last day' : 'Ends'}</span>{field('endDate', DateField, 'End date')}{!draft.allDay && field('endTime', TimeField, 'End time')}</div>
      <p id="cp-time-err" className="cp-terr" role={tried ? 'alert' : undefined}>{error}</p>
      <div className="cp-actions">
        <button type="button" className="gb cp-btn" onClick={close}>Cancel</button>
        <button type="submit" className="gb cp-btn">Save time</button>
      </div>
    </form>
  )
}

/** Details for one item. Events are editable (title, time, calendar, notes); assignments and exams have a button to their dialog. */
export function EventPopover({ item, snapshot, anchor, fresh, onDuplicate, onDelete, onTime, onEdit }: PopoverProps) {
  const dispatch = useDispatch()
  const boxRef = useRef<HTMLDivElement>(null)
  useFloating(boxRef, anchor)
  const editable = item.eventId !== null
  const id = item.eventId
  const [title, setTitle] = useState(item.title)
  const [notes, setNotes] = useState(item.notes ?? '')
  const [picking, setPicking] = useState(false)
  const [timing, setTiming] = useState(false)
  const event = snapshot.events.find(e => e.id === id)
  const titleRef = useRef<HTMLInputElement>(null)
  // Latest drafts, so closing the popover (Esc, click outside) commits what was typed.
  const live = useRef({ title, notes, item })
  live.current = { title, notes, item }
  // What was last sent, so Enter followed by blur (or close) does not dispatch the same change twice.
  const sent = useRef({ title: item.title, notes: item.notes ?? null })

  const commitTitle = () => {
    const { title: t, item: it } = live.current
    const v = t.trim()
    if (!it.eventId) return
    if (!v) { setTitle(sent.current.title); return }
    if (v !== sent.current.title) { sent.current.title = v; dispatch({ type: 'event.update', targetId: it.eventId, patch: { title: v } }) }
  }
  const commitNotes = () => {
    const { notes: n, item: it } = live.current
    if (!it.eventId) return
    const v = n.trim() ? n : null
    if (v !== sent.current.notes) { sent.current.notes = v; dispatch({ type: 'event.update', targetId: it.eventId, patch: { notes: v } }) }
  }
  const commits = useRef({ commitTitle, commitNotes }); commits.current = { commitTitle, commitNotes }
  const here = useIsPresent()
  useEffect(() => { if (!here) { commits.current.commitTitle(); commits.current.commitNotes() } }, [here]) // as it starts closing
  useEffect(() => () => { commits.current.commitTitle(); commits.current.commitNotes() }, [])

  useEffect(() => {
    if (fresh && titleRef.current) { titleRef.current.focus({ preventScroll: true }); titleRef.current.select() }
    else boxRef.current?.focus({ preventScroll: true })
  }, [fresh, boxRef])

  const when = whenText(item, snapshot)
  const cal = snapshot.calendars.find(c => c.id === item.calendarId)

  if (!editable) {
    const a = item.kind === 'assignment' ? snapshot.assignments.find(x => x.id === item.id) : undefined
    const ex = item.kind === 'exam' ? snapshot.exams.find(x => x.id === item.id) : undefined
    const course = a?.course ?? ex?.course
    return (
      <Floating boxRef={boxRef} className="cp" label={`${item.kind === 'exam' ? 'Exam' : 'Assignment'} details`}>
        <p className="cp-kind">{item.kind === 'exam' ? 'Exam' : 'Assignment'}{course ? ` · ${course}` : ''}</p>
        <h3 className={item.done ? 'cp-title ro done' : 'cp-title ro'}>{item.title}</h3>
        <p className="cp-when">{when[0]}<br />{when[1]}</p>
        {ex?.location && <p className="cp-when">{ex.location}</p>}
        <p className={`cp-status ${item.cls}`}>{item.done ? 'Completed' : ex ? (Date.parse(ex.endsAt) > Date.now() ? 'Upcoming' : 'Over') : 'Open'}</p>
        <div className="cp-actions one"><button type="button" className="gb cp-btn" aria-haspopup="dialog" onClick={onEdit}>Edit</button></div>
      </Floating>
    )
  }

  return (
    <Floating boxRef={boxRef} className="cp" label="Event details"
      onKeyDown={e => { if (e.key === 'Escape' && (picking || timing)) { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); if (picking) setPicking(false); else setTiming(false) } }}>
      <input ref={titleRef} className="cp-title" aria-label="Title" value={title} spellCheck={false}
        onChange={e => setTitle(e.target.value)} onBlur={commitTitle}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commitTitle(); boxRef.current?.focus({ preventScroll: true }) } }} />
      {timing && event
        ? <TimeForm ev={event} onSave={patch => onTime(event.id, patch)} onClose={() => { setTiming(false); boxRef.current?.focus({ preventScroll: true }) }} />
        : (
          <div className="cp-whenrow">
            <p className="cp-when">{when[0]}<br />{when[1]}</p>
            <button type="button" className="gb cp-btn" aria-label="Change time" onClick={() => setTiming(true)}>Change</button>
          </div>
        )}
      <div className="cp-cal">
        <button type="button" className="cp-calbtn" aria-expanded={picking} aria-label={`Calendar: ${cal?.name ?? 'none'}`} onClick={() => setPicking(p => !p)}>
          <span className="cdot" style={{ background: cal?.color }} />
          <span className="cp-calname">{cal?.name ?? 'No calendar'}</span>
          <ChevronDown size={12} />
        </button>
        {picking && (
          <ul className="cp-callist" role="listbox" aria-label="Calendar">
            {snapshot.calendars.map(c => (
              <li key={c.id} role="option" aria-selected={c.id === item.calendarId}>
                <button type="button" className="cp-calopt" onClick={() => {
                  setPicking(false)
                  if (id && c.id !== item.calendarId) dispatch({ type: 'event.update', targetId: id, patch: { calendarId: c.id } })
                }}>
                  <span className="cdot" style={{ background: c.color }} />
                  <span className="cp-calname">{c.name}</span>
                  {c.id === item.calendarId && <Check size={12} />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <textarea className="cp-notes" aria-label="Notes" placeholder="Add notes" rows={3} value={notes}
        onChange={e => setNotes(e.target.value)} onBlur={commitNotes} />
      <div className="cp-actions">
        <button type="button" className="gb cp-btn" onClick={onDuplicate}>Duplicate</button>
        <button type="button" className="gb cp-btn danger" onClick={onDelete}>Delete</button>
      </div>
    </Floating>
  )
}

export interface MenuItem { label: string; run: () => void; danger?: boolean; /** The row it was opened from goes away. */ leaves?: boolean }

/** The right-click menu, of the calendar and the lists alike. Opening, closing and the focus are RowMenu.tsx's job. */
export function ContextMenu({ keys, x, y, label, items, onPick }: { keys: boolean; x: number; y: number; label: string; items: MenuItem[]; onPick: (item: MenuItem) => void }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const point = useRef({ x, y }).current
  useFloating(boxRef, null, point)
  useEffect(() => { (keys ? boxRef.current?.querySelector<HTMLElement>('button') : boxRef.current)?.focus({ preventScroll: true }) }, [boxRef, keys]) // no focus ring after a click
  const onKeyDown = (e: React.KeyboardEvent) => {
    const bs = [...(boxRef.current?.querySelectorAll<HTMLElement>('button') ?? [])], i = bs.indexOf(document.activeElement as HTMLElement)
    const to = e.key === 'ArrowDown' ? (i + 1) % bs.length : e.key === 'ArrowUp' ? (i < 1 ? bs.length : i) - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? bs.length - 1 : -1
    if (to < 0) return
    e.preventDefault(); bs[to]?.focus()
  }
  return (
    <Floating boxRef={boxRef} className="cmenu" label={label} onKeyDown={onKeyDown}>
      <div role="menu" aria-label={label} onContextMenu={e => e.preventDefault()}>
        {items.map(it => <button key={it.label} type="button" role="menuitem" className={it.danger ? 'cm-item danger' : 'cm-item'} onClick={() => onPick(it)}>{it.label}</button>)}
      </div>
    </Floating>
  )
}
