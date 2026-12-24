import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useSnapshot, useUi, type CalendarLook } from '../../data/DataProvider.tsx'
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
        <span className="cm-name">{label}</span>
      </label>
      {look && <LookEdit real={look} name={label} color={color!} line={line} />}
    </li>
  )
}

/** Blueprint: the calendar's colour as a line at the end of its row. Clicked, or the row right-clicked, it opens your own colour and name for it. */
function LookEdit({ real, name, color, line }: { real: Calendar; name: string; color: string; line: RefObject<HTMLButtonElement | null> }) {
  const { ui, setCalendarLook } = useUi(), look = ui.calendarLooks[real.id], was = useRef(look)
  const id = `cal-look-${real.id}`, set = (patch: CalendarLook) => setCalendarLook(real.id, { ...look, ...patch }), hide = () => document.getElementById(id)!.hidePopover()
  return (
    <>
      <button ref={line} type="button" className="cm-line" popoverTarget={id} aria-label={`Color and name of ${name}`} title="Color and name"><span style={{ '--cc': color } as React.CSSProperties} /></button>
      <PickerPop id={id} label={`Color and name of ${name}`} accent={color.toLowerCase()} onPick={c => set({ color: c })} onOpen={() => { was.current = look }} onCancel={() => setCalendarLook(real.id, was.current ?? null)}>
        <input className="gi" aria-label="Calendar name" defaultValue={name} placeholder={real.name} maxLength={40} spellCheck={false} autoComplete="off" onChange={e => set({ name: e.target.value.trim() })}
          onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); hide() } }} />
        {(name !== real.name || color !== real.color) && <button type="button" className="cm-reset" onClick={() => { setCalendarLook(real.id, null); hide() }}>Back to {real.name} and its color</button>}
      </PickerPop>
    </>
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
      <div id="bp-calendars" popover="auto" className="bp-menu cm-inner" role="dialog" aria-label="Calendars"><p className="h">Calendars</p><CalendarToggles looks /></div>
    </div>
  )
}
