import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Panel } from '../Panel.tsx'
import { Segmented } from '../Segmented.tsx'
import { ChevronLeft, ChevronRight } from '../icons.tsx'
import { useCalendarItems, useDispatch, useNow, useSnapshot, useUi } from '../../data/DataProvider.tsx'
import { uid } from '../../data/storage.ts'
import type { CalendarEvent, EventPatch } from '../../data/types.ts'
import { addDays, addMonths, dayTitle, isoLocal, monthTitle, rangeTitle, weekTitle } from './dates.ts'
import { useMotion } from '../../motion.ts'
import { WeekView } from './WeekView.tsx'
import { MonthView } from './MonthView.tsx'
import { MiniMonth } from './MiniMonth.tsx'
import { CalendarsDrop, CalendarsMenu } from './CalendarsMenu.tsx'
import { ContextMenu, EventPopover } from './EventPopover.tsx'
import { UndoToast, type Undoable } from './UndoToast.tsx'
import { CalCtx, keyOf, type CalInteract } from './interact.ts'
import './calendar.css'

interface Pop { key: string; el: HTMLElement; fresh: boolean }
interface Menu { key: string; x: number; y: number; el: HTMLElement }

const typing = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

export function CalendarPanel() {
  const m = useMotion()
  const snapshot = useSnapshot()
  const dispatch = useDispatch()
  const now = useNow()
  const { ui, setCalendarView } = useUi()
  const [anchor, setAnchor] = useState<Date>(() => new Date())
  const items = useCalendarItems()
  const view = ui.calendarView
  const unit = view === '5day' ? '5 days' : view
  const move = (dir: 1 | -1) => setAnchor(a => (view === 'day' ? addDays(a, dir) : view === '5day' ? addDays(a, 5 * dir) : view === 'week' ? addDays(a, 7 * dir) : addMonths(a, dir)))
  const title = view === 'day' ? dayTitle(anchor) : view === '5day' ? rangeTitle(anchor, 5) : view === 'week' ? weekTitle(anchor, ui.weekStart) : monthTitle(anchor)

  const panel = useRef<HTMLDivElement>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [pop, setPop] = useState<Pop | null>(null)
  const [menu, setMenu] = useState<Menu | null>(null)
  const [pending, setPending] = useState<{ key: string; fresh: boolean; focusOnly?: boolean } | null>(null)
  const returnTo = useRef<{ key: string; el: HTMLElement } | null>(null)

  const findEl = useCallback((key: string): HTMLElement | null =>
    panel.current?.querySelector<HTMLElement>(`[data-ek="${CSS.escape(key)}"]`) ?? null, [])

  /** Close popover/menu; focus returns to the block (or its replacement after a re-render), else the grid. */
  const closeAll = useCallback((focus = true) => {
    setPop(p => { if (p && focus) returnTo.current = { key: p.key, el: p.el }; return null })
    setMenu(mn => { if (mn && focus) returnTo.current = { key: mn.key, el: mn.el }; return null })
  }, [])
  useEffect(() => {
    if (pop || menu || !returnTo.current) return
    const r = returnTo.current; returnTo.current = null
    const id = requestAnimationFrame(() => {
      const a = document.activeElement
      if (a && a !== document.body && !a.closest('.cal-float')) return // focus already moved on purpose
      const el = r.el.isConnected ? r.el : findEl(r.key)
      ;(el ?? panel.current?.querySelector<HTMLElement>('.wk-scroll, .mo-grid'))?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(id)
  }, [pop, menu, findEl])

  const eventOf = (key: string): CalendarEvent | undefined => snapshot.events.find(e => e.id === key)

  const duplicate = (key: string, openCopy: boolean) => {
    const ev = eventOf(key); if (!ev) return
    const copy: CalendarEvent = { ...ev, id: uid(), source: 'manual' }
    dispatch({ type: 'event.add', event: copy })
    setSelected(copy.id); closeAll(false)
    setPending({ key: copy.id, fresh: false, focusOnly: !openCopy })
  }
  // Every delete (popover, right-click menu, key) comes through here; the event is kept for Undo.
  const [undoable, setUndoable] = useState<Undoable | null>(null)
  const remove = (key: string) => {
    const ev = eventOf(key)
    if (!ev) return
    dispatch({ type: 'event.delete', targetId: key })
    setUndoable({ did: 'deleted', event: ev })
    setSelected(null); closeAll()
  }
  // The pop-up may save a time while it closes, so look at the newest events: one just deleted stays deleted.
  const events = useRef(snapshot.events); events.current = snapshot.events
  const setTime = (id: string, patch: EventPatch) => {
    const ev = events.current.find(e => e.id === id)
    if (!ev) return
    dispatch({ type: 'event.update', targetId: id, patch })
    setUndoable({ did: 'moved', event: ev })
  }
  const undo = () => {
    if (!undoable) return
    const { did, event } = undoable, { startsAt, endsAt, allDay } = event
    dispatch(did === 'deleted' ? { type: 'event.add', event } : { type: 'event.update', targetId: event.id, patch: { startsAt, endsAt, allDay } })
    setUndoable(null)
  }

  // After an add, open (or just focus) the new block once it has rendered.
  useLayoutEffect(() => {
    if (!pending) return
    const el = findEl(pending.key)
    if (!el) return
    setPending(null)
    if (pending.focusOnly) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'nearest' }); return }
    el.scrollIntoView({ block: 'nearest' })
    setPop({ key: pending.key, el, fresh: pending.fresh })
  }, [pending, items, findEl])
  // Give up on a pending open that never renders (e.g. folded under "+N more").
  useEffect(() => { if (!pending) return; const t = setTimeout(() => setPending(null), 600); return () => clearTimeout(t) }, [pending])

  const ix = useMemo<CalInteract>(() => ({
    selected,
    open: (key, el) => { setSelected(key); setMenu(null); setPop(p => (p && p.key === key && p.el === el ? p : { key, el, fresh: false })) },
    context: (key, x, y, el) => {
      setSelected(key); setPop(null)
      setMenu(snapshot.events.some(e => e.id === key) ? { key, x, y, el } : null)
    },
    create: (start, allDay) => {
      const hidden = new Set(ui.hiddenCalendars)
      const cal = snapshot.calendars.find(c => c.id === 'cal-personal' && !hidden.has(c.id)) ?? snapshot.calendars.find(c => !hidden.has(c.id)) ?? snapshot.calendars[0]
      if (!cal) return
      const end = allDay ? addDays(start, 1) : new Date(start.getTime() + 3_600_000)
      const ev: CalendarEvent = { id: uid(), title: 'New event', startsAt: isoLocal(start), endsAt: isoLocal(end), allDay, calendarId: cal.id, notes: null, kind: 'personal', source: 'manual' }
      dispatch({ type: 'event.add', event: ev })
      setSelected(ev.id); setPop(null); setMenu(null)
      setPending({ key: ev.id, fresh: true })
    },
  }), [selected, snapshot, ui.hiddenCalendars, dispatch])

  // Outside clicks close the floating layers and drop the selection; Esc closes; Delete (Cmd+Backspace on a Mac) removes the selected event; Ctrl/Cmd+Z undoes a delete or a new time while its toast shows.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if ((t as HTMLElement).closest?.('.cal-float')) return
      const hit = (t as HTMLElement).closest?.('[data-ek]')
      if (!hit) { setSelected(null) }
      if (menu) setMenu(null)
      if (pop && hit !== pop.el) setPop(null)
    }
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return // Blueprint's Settings: the calendar behind it is out of reach
      if (e.key === 'Escape' && (pop || menu)) { closeAll(); return }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z' && undoable && !typing(e.target)) {
        e.preventDefault(); undo(); return
      }
      if ((e.key === 'Delete' || (e.key === 'Backspace' && e.metaKey)) && selected && !typing(e.target) && !e.repeat && eventOf(selected)) {
        e.preventDefault(); remove(selected)
      }
    }
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  })

  // An item that disappears (deleted, hidden, moved to a hidden calendar) takes its popover with it.
  const popItem = pop ? items.find(i => keyOf(i) === pop.key) : undefined
  useEffect(() => { if (pop && !popItem) setPop(null) }, [pop, popItem])
  useEffect(() => { if (selected && !items.some(i => keyOf(i) === selected)) setSelected(null) }, [items, selected])

  const openDay = (d: Date) => {
    // The button pressed goes away with its view: from the keyboard, carry on at the Day button.
    if (document.activeElement?.matches('.cal-body :focus-visible')) panel.current?.querySelector<HTMLElement>('.cal-ctl [aria-label="Day"]')?.focus()
    setAnchor(d); setCalendarView('day')
  }
  const grid = view === 'month'
    ? <MonthView anchor={anchor} items={items} now={now} onOpenDay={openDay} />
    : <WeekView anchor={anchor} items={items} now={now} mode={view} onOpenDay={openDay} />

  return (
    <CalCtx.Provider value={ix}>
      {/* Before the panel: after it, this box would stand between the calendar and its drag handle. */}
      <UndoToast what={undoable} onUndo={undo} onDone={() => setUndoable(null)} />
      <Panel grow className="cal-panel">
        <div ref={panel} className="cal-wrap">
          <div className="cal-head">
            <h2 className="cal-title">{title}</h2>
            <div className="cal-ctl">
              {ui.theme === 'blueprint' ? <CalendarsDrop /> : ui.theme === 'atrium' && <CalendarsMenu />}
              <Segmented ariaLabel="Calendar view" value={view} onChange={setCalendarView}
                options={[{ id: 'day', label: 'D', ariaLabel: 'Day' }, { id: '5day', label: '5D', ariaLabel: '5 days' }, { id: 'week', label: 'W', ariaLabel: 'Week' }, { id: 'month', label: 'M', ariaLabel: 'Month' }]} />
              {ui.theme === 'blueprint' && <span className="cal-strip" aria-hidden="true" />}
              <div role="group" aria-label="Navigate" className="cal-nav">
                <button type="button" className="cn ic" aria-label={`Previous ${unit}`} onClick={() => move(-1)}><ChevronLeft /></button>
                <button type="button" className="cn" onClick={() => setAnchor(new Date(now))}>Today</button>
                <button type="button" className="cn ic" aria-label={`Next ${unit}`} onClick={() => move(1)}><ChevronRight /></button>
              </div>
            </div>
          </div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={view} className="cal-body" initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0, transition: m.swap.enter }} exit={{ opacity: 0, transition: m.swap.exit }}>
              {view === 'day'
                ? <div className="dv">{grid}<MiniMonth anchor={anchor} now={now} items={items} onPick={setAnchor} /></div>
                : grid}
            </motion.div>
          </AnimatePresence>
        </div>
      </Panel>
      <AnimatePresence>
        {pop && popItem && (
          <EventPopover key={pop.key} item={popItem} snapshot={snapshot} anchor={pop.el} fresh={pop.fresh}
            onDuplicate={() => duplicate(pop.key, true)} onDelete={() => remove(pop.key)} onTime={setTime} />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {menu && (
          <ContextMenu key={`${menu.key}@${menu.x},${menu.y}`} x={menu.x} y={menu.y}
            onDuplicate={() => duplicate(menu.key, false)} onDelete={() => remove(menu.key)} />
        )}
      </AnimatePresence>
    </CalCtx.Provider>
  )
}
