import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'motion/react'
import type { CalendarItem } from '../../data/derive.ts'
import { fmtClock, fmtTimeRange } from '../../data/derive.ts'
import type { Snapshot } from '../../data/types.ts'
import { useDispatch } from '../../data/DataProvider.tsx'
import { useMotion } from '../../motion.ts'
import { ChevronDown, Check } from '../icons.tsx'
import { addDays, longDay, sameDay, shortDay } from './dates.ts'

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
}

/** Details for one item. Events are editable (title, calendar, notes); assignments and exams are read-only. */
export function EventPopover({ item, snapshot, anchor, fresh, onDuplicate, onDelete }: PopoverProps) {
  const dispatch = useDispatch()
  const boxRef = useRef<HTMLDivElement>(null)
  useFloating(boxRef, anchor)
  const editable = item.eventId !== null
  const id = item.eventId
  const [title, setTitle] = useState(item.title)
  const [notes, setNotes] = useState(item.notes ?? '')
  const [picking, setPicking] = useState(false)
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
        <p className={`cp-status ${item.cls}`}>{item.done ? 'Completed' : item.kind === 'exam' ? 'Upcoming' : 'Open'}</p>
      </Floating>
    )
  }

  return (
    <Floating boxRef={boxRef} className="cp" label="Event details"
      onKeyDown={e => { if (e.key === 'Escape' && picking) { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); setPicking(false) } }}>
      <input ref={titleRef} className="cp-title" aria-label="Title" value={title} spellCheck={false}
        onChange={e => setTitle(e.target.value)} onBlur={commitTitle}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commitTitle(); boxRef.current?.focus({ preventScroll: true }) } }} />
      <p className="cp-when">{when[0]}<br />{when[1]}</p>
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

/** Right-click menu on an event: Duplicate, Delete. */
export function ContextMenu({ x, y, onDuplicate, onDelete }: { x: number; y: number; onDuplicate: () => void; onDelete: () => void }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const point = useRef({ x, y }).current
  useFloating(boxRef, null, point)
  useEffect(() => { boxRef.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true }) }, [boxRef])
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const bs = [...(boxRef.current?.querySelectorAll<HTMLElement>('button') ?? [])]
    const i = bs.indexOf(document.activeElement as HTMLElement)
    bs[(i + (e.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length]?.focus()
  }
  return (
    <Floating boxRef={boxRef} className="cmenu" label="Event actions" onKeyDown={onKeyDown}>
      <div role="menu" aria-label="Event actions">
        <button type="button" role="menuitem" className="cm-item" onClick={onDuplicate}>Duplicate</button>
        <button type="button" role="menuitem" className="cm-item danger" onClick={onDelete}>Delete</button>
      </div>
    </Floating>
  )
}
