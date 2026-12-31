import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useDispatch, useSnapshot, useUi, type CalendarLook } from '../../data/DataProvider.tsx'
import { uid } from '../../data/storage.ts'
import { freshColor, isOwn, NAME_MAX, nameProblem } from './calendarNames.ts'
import type { Calendar } from '../../data/types.ts'
import { PickerPop } from '../Blueprint/AccentPicker.tsx'
import { useMotion } from '../../motion.ts'
import { Check, StackIcon } from '../icons.tsx'

/* Size math in rem, mirrored in calendar.css (.cm-*): padding 1 top / 1 bottom, title row 3.8 + gap 0.6,
   rows 3.2 each, separator 1.2 + 1px, border 2px. Kept here so the pane morphs to its exact content height. */
const ROW = 3.2, SEP = 1.3, TOP = 1.0 + 3.8 + 0.6, BOTTOM = 1.0 + 0.2

function Row({ on, color, label, onToggle, look }: { on: boolean; color?: string; label: string; onToggle: () => void; look?: Calendar }) {
  const line = useRef<HTMLButtonElement>(null)
  return (
    <li onContextMenu={look && (e => { if ((e.target as Element).closest('[popover]') !== e.currentTarget.closest('[popover]')) return; e.preventDefault(); line.current!.click() })}>
      <label className="cm-row" style={color ? { '--cc': color } as React.CSSProperties : undefined}>
        <input type="checkbox" className="cm-cb" checked={on} onChange={onToggle} />
        <span className="cm-box" aria-hidden="true">{on && <Check size={11} />}</span>
        {color && !look && <span className="cdot" style={{ background: color }} aria-hidden="true" />}
        <span className="cm-name" title={label}>{label}</span>
      </label>
      {look && <LookEdit real={look} name={label} color={color!} line={line} />}
    </li>
  )
}

/** Your colour and name for a calendar, in a pop-up. In Blueprint's list its button is the colour as a line at the end of the row
 *  (clicked, or the row right-clicked); with `button` it is that, as in Settings.
 *  A calendar of yours is saved itself, once, as the pop-up closes. A feed's keeps its own name and color: only how you see it here changes. */
export function LookEdit({ real, name, color, line, button }: { real: Calendar; name: string; color: string; line?: RefObject<HTMLButtonElement | null>; button?: string }) {
  const { ui, setCalendarLook } = useUi(), look = ui.calendarLooks[real.id], was = useRef(look)
  const { calendars } = useSnapshot(), dispatch = useDispatch(), own = isOwn(real)
  const id = `cal-look-${button ? 'set-' : ''}${real.id}`, hide = () => document.getElementById(id)!.hidePopover()
  const set = (patch: CalendarLook) => setCalendarLook(real.id, { ...look, ...patch })
  const [draft, setDraft] = useState<CalendarLook | null>(null)
  const waiting = useRef<CalendarLook | null>(null)
  const change = (patch: CalendarLook) => { waiting.current = { ...waiting.current, ...patch }; setDraft(waiting.current) }
  const drop = () => { waiting.current = null; setDraft(null) }
  const problem = own && draft?.name !== undefined ? nameProblem(draft.name, calendars, real.id) : ''
  const save = () => {
    const d = waiting.current
    if (!d) return
    drop()
    const to = d.name !== undefined && !nameProblem(d.name, calendars, real.id) ? d.name.trim() : name, hue = d.color ?? color
    const patch = { ...(to !== real.name && { name: to }), ...(hue !== real.color && { color: hue }) }
    if (Object.keys(patch).length) dispatch({ type: 'calendar.update', targetId: real.id, patch })
    if (look) setCalendarLook(real.id, null) // or an older look would hide what was just saved
  }
  const last = useRef(save); last.current = save
  useEffect(() => () => last.current(), []) // Settings closed with the pop-up still open
  return (
    <>
      <button ref={line} type="button" className={button ? 'sig-act' : 'cm-line'} popoverTarget={id} aria-label={`Color and name of ${name}`} title="Color and name">
        {button ?? <span style={{ '--cc': draft?.color ?? color } as React.CSSProperties} />}
      </button>
      <PickerPop id={id} label={`Color and name of ${name}`} accent={color.toLowerCase()} onPick={c => (own ? change({ color: c }) : set({ color: c }))}
        onOpen={() => { was.current = look }} onClose={save} onCancel={() => (own ? drop() : setCalendarLook(real.id, was.current ?? null))}>
        <input className="gi" aria-label="Calendar name" defaultValue={name} placeholder={real.name} maxLength={own ? NAME_MAX : 40} spellCheck={false} autoComplete="off"
          onChange={e => (own ? change({ name: e.target.value }) : set({ name: e.target.value.trim() }))}
          onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); if (!problem) hide() } }} />
        {problem && <p className="cm-err" role="alert">{problem}</p>}
        {!own && (name !== real.name || color !== real.color) && <button type="button" className="cm-reset" onClick={() => { setCalendarLook(real.id, null); hide() }}>Back to {real.name} and its color</button>}
      </PickerPop>
    </>
  )
}

/** A field for a calendar to add; Enter adds it. */
function NewCalendar() {
  const { calendars } = useSnapshot(), dispatch = useDispatch()
  const [draft, setDraft] = useState('')
  const [said, setSaid] = useState('')
  const add = () => {
    const name = draft.trim()
    if (!name) return
    const problem = nameProblem(name, calendars)
    if (problem) return setSaid(problem)
    dispatch({ type: 'calendar.add', calendar: { id: uid(), name, color: freshColor(calendars), source: 'manual' } })
    setDraft(''); setSaid(`Added “${name}”.`)
  }
  return (
    <div className="cm-new">
      <input className="gi" aria-label="New calendar" placeholder="New calendar" maxLength={NAME_MAX} autoComplete="off" spellCheck={false} value={draft}
        onChange={e => { setDraft(e.target.value); setSaid('') }} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); add() } }} />
      <p className="cm-said" role="status">{said}</p>
    </div>
  )
}

/** The calendar on/off lists, shared with Liquid's sidebar. */
export function CalendarToggles({ looks = false }: { looks?: boolean }) {
  const { calendars } = useSnapshot()
  const { ui, realCalendars, toggleCalendar, setHideAssignments, setHideExams } = useUi()
  const hidden = new Set(ui.hiddenCalendars)
  return (
    <>
      <ul className="cm-list">
        {calendars.map(c => <Row key={c.id} on={!hidden.has(c.id)} color={c.color} label={c.name} onToggle={() => toggleCalendar(c.id)} look={looks ? realCalendars.find(r => r.id === c.id) : undefined} />)}
      </ul>
      <hr className="cm-sep" />
      <ul className="cm-list">
        <Row on={!ui.hideAssignments} label="Assignments" onToggle={() => setHideAssignments(!ui.hideAssignments)} />
        <Row on={!ui.hideExams} label="Exams" onToggle={() => setHideExams(!ui.hideExams)} />
      </ul>
    </>
  )
}

/** The calendars button expands into the calendar list and collapses back, like the settings gear:
 *  one glass element animating width/height/borderRadius (no transform, so the blur holds). */
export function CalendarsMenu() {
  const { calendars } = useSnapshot()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const slot = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<{ top: number; right: number } | null>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)
  const reduce = useReducedMotion()
  const m = useMotion()

  // The pane lives in a fixed layer on <body>, pinned over its slot in the header. Inside the calendar
  // panel it would be under the panel's own backdrop-filter, which makes the panel the backdrop root:
  // the pane would then blur only the panel's contents, not the page (and text showed through crisp).
  useLayoutEffect(() => {
    const el = slot.current
    if (!el) return
    const pin = () => { const r = el.getBoundingClientRect(); setAt(a => (a && a.top === r.top && a.right === innerWidth - r.right ? a : { top: r.top, right: innerWidth - r.right })) }
    pin()
    const ro = new ResizeObserver(pin); ro.observe(el); ro.observe(document.documentElement)
    // The slot also moves when panels above it grow, or its row changes width as fonts load.
    for (const x of [el.closest('main'), el.closest('.cal-head'), el.parentElement]) ro.observe(x!)
    addEventListener('resize', pin); addEventListener('scroll', pin, true)
    return () => { ro.disconnect(); removeEventListener('resize', pin); removeEventListener('scroll', pin, true) }
  }, [])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  useEffect(() => {
    if (open) {
      wasOpen.current = true
      root.current?.querySelector<HTMLElement>('.cm-cb')?.focus({ preventScroll: true })
    } else if (wasOpen.current) {
      wasOpen.current = false
      const id = requestAnimationFrame(() => {
        const a = document.activeElement
        if (!a || a === document.body || root.current?.contains(a)) btn.current?.focus({ preventScroll: true })
      })
      return () => cancelAnimationFrame(id)
    }
  }, [open])

  const h = TOP + (calendars.length + 2) * ROW + SEP + BOTTOM
  const size = { width: open ? 'var(--cm-w)' : 'var(--cm-s)', height: open ? `${h}rem` : 'var(--cm-s)', borderRadius: open ? 'var(--radius-panel)' : 'var(--radius-control)' }
  const shadowFade = open ? { duration: 0.2, ease: [0.2, 0.8, 0.2, 1] as const } : { duration: 0.12, ease: 'easeOut' as const, delay: reduce ? 0 : 0.24 }
  return (
    <div className="calsel" ref={slot}>
      {at && createPortal(
    <div className="calsel-layer" ref={root} style={{ top: at.top, right: at.right }}>
      <motion.div className="cm-shadow" aria-hidden="true" initial={false}
        animate={{ ...size, opacity: open ? 1 : 0 }} transition={{ ...m.expand, opacity: shadowFade }} />
      <motion.div className={open ? 'gl cm-pop open' : 'gl cm-pop shut'} initial={false} animate={size} transition={m.expand}
        role={open ? 'dialog' : undefined} aria-label={open ? 'Calendars' : undefined}
        onClick={open ? undefined : () => setOpen(true)}>
        <motion.button ref={btn} type="button" className="gb ic cm-btn" {...m.press} aria-label={open ? 'Close calendars' : 'Calendars'} aria-expanded={open}
          title={open ? undefined : 'Calendars'} onClick={e => { e.stopPropagation(); setOpen(o => !o) }}>
          <StackIcon />
        </motion.button>
        <AnimatePresence>
          {open && (
            <motion.div key="inner" className="cm-inner"
              initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.12, duration: 0.22 } }} exit={{ opacity: 0, transition: { duration: 0.08 } }}>
              <p className="cm-title">Calendars</p>
              <CalendarToggles />
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>, document.body)}
    </div>
  )
}

/** Blueprint's: the button stays a cell of the head, and the list drops down under it. A native popover, so the browser puts it on top, closes it on Esc or a click elsewhere and hands the focus back. */
export function CalendarsDrop() {
  return (
    <div className="calsel">
      <button type="button" className="gb ic cm-btn" popoverTarget="bp-calendars" aria-label="Calendars" title="Calendars"><StackIcon /></button>
      <div id="bp-calendars" popover="auto" className="bp-menu cm-inner" role="dialog" aria-label="Calendars"><p className="h">Calendars</p><CalendarToggles looks /><NewCalendar /></div>
    </div>
  )
}
