import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Panel } from '../Panel.tsx'
import { Segmented } from '../Segmented.tsx'
import { ChevronLeft, ChevronRight } from '../icons.tsx'
import { ALL_THEMES, useCalendarItems, useDispatch, useNow, useSnapshot, useUi } from '../../data/DataProvider.tsx'
import { uid } from '../../data/storage.ts'
import type { CalendarEvent, EventPatch } from '../../data/types.ts'
import { inScope, meetings, oldValues, seriesChanges, type Rule, type Scope } from './series.ts'
import { addDays, addMonths, dayTitle, isoLocal, monthTitle, rangeTitle, weekTitle } from './dates.ts'
import { useMotion } from '../../motion.ts'
import { WeekView } from './WeekView.tsx'
import { MonthView } from './MonthView.tsx'
import { MiniMonth } from './MiniMonth.tsx'
import { CalendarsDrop, CalendarsMenu } from './CalendarsMenu.tsx'
import { EventPopover } from './EventPopover.tsx'
import { useWork } from '../Lists/WorkForm.tsx'
import { useRowMenu } from '../Lists/RowMenu.tsx'
import { TWICE_MS } from '../Lists/useHold.ts'
import { CalCtx, keyOf, type CalInteract } from './interact.ts'
import './calendar.css'

interface Pop { key: string; el: HTMLElement; fresh: boolean }

const typing = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

export function CalendarPanel() {
  const m = useMotion()
  const snapshot = useSnapshot()
  const dispatch = useDispatch()
  const now = useNow()
  const { ui, setCalendarView } = useUi()
  const [anchor, setAnchor] = useState<Date>(() => new Date())
  const items = useCalendarItems(anchor)
  const view = ui.calendarView
  const unit = view === '5day' ? '5 days' : view
  const move = (dir: 1 | -1) => setAnchor(a => (view === 'day' ? addDays(a, dir) : view === '5day' ? addDays(a, 5 * dir) : view === 'week' ? addDays(a, 7 * dir) : addMonths(a, dir)))
  const title = view === 'day' ? dayTitle(anchor) : view === '5day' ? rangeTitle(anchor, 5) : view === 'week' ? weekTitle(anchor, ui.weekStart) : monthTitle(anchor)

  const panel = useRef<HTMLDivElement>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [pop, setPop] = useState<Pop | null>(null)
  const [pending, setPending] = useState<{ key: string; fresh: boolean; focusOnly?: boolean } | null>(null)
  const returnTo = useRef<{ key: string; el: HTMLElement } | null>(null)

  const findEl = useCallback((key: string): HTMLElement | null =>
    panel.current?.querySelector<HTMLElement>(`[data-ek="${CSS.escape(key)}"]`) ?? null, [])

  const rowMenu = useRowMenu(), waiting = useRef(0)
  useEffect(() => () => clearTimeout(waiting.current), [])
  /** Close the popover; focus returns to the block (or its replacement after a re-render), else the grid. */
  const closeAll = useCallback((focus = true) => {
    setPop(p => { if (p && focus) returnTo.current = { key: p.key, el: p.el }; return null })
  }, [])
  useEffect(() => {
    if (pop || !returnTo.current) return
    const r = returnTo.current; returnTo.current = null
    const id = requestAnimationFrame(() => {
      const a = document.activeElement
      if (a && a !== document.body && !a.closest('.cal-float')) return // focus already moved on purpose
      const el = r.el.isConnected ? r.el : findEl(r.key)
      ;(el ?? panel.current?.querySelector<HTMLElement>('.wk-scroll, .mo-grid'))?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(id)
  }, [pop, findEl])

  const eventOf = (key: string): CalendarEvent | undefined => snapshot.events.find(e => e.id === key)

  const duplicate = (key: string, openCopy: boolean, patch?: EventPatch) => {
    const ev = eventOf(key); if (!ev) return
    const copy: CalendarEvent = { ...ev, ...patch, id: uid(), source: 'manual' }
    delete copy.series // the copy is on its own
    dispatch({ type: 'event.add', event: copy })
    setSelected(copy.id); closeAll(false)
    setPending({ key: copy.id, fresh: false, focusOnly: !openCopy })
  }
  /** Before blocks go: on to the next one that stays, or else the calendar. */
  const landAfter = (key: string, gone: string[]) => {
    const all = [...panel.current?.querySelectorAll<HTMLElement>('[data-ek]') ?? []]
    const next = all.slice(all.findIndex(el => el.dataset.ek === key) + 1).find(el => !gone.includes(el.dataset.ek!))
    ;(next ?? panel.current?.querySelector<HTMLElement>('.wk-scroll, .mo-grid'))?.focus({ preventScroll: true })
  }
  // Every delete (popover, right-click menu, key) comes through here; the event is kept for Undo.
  const { openWork, offerUndo } = useWork()
  const remove = (key: string) => {
    const ev = eventOf(key)
    if (!ev) return
    landAfter(key, [key])
    dispatch({ type: 'event.delete', targetId: key })
    offerUndo({ did: 'Deleted', id: ev.id, title: ev.title, undo: () => dispatch({ type: 'event.add', event: ev }) })
    setSelected(null); closeAll(false)
  }
  // The pop-up may save a time while it closes, so look at the newest events: one just deleted stays deleted.
  const events = useRef(snapshot.events); events.current = snapshot.events
  const setTime = (id: string, patch: EventPatch) => {
    const ev = events.current.find(e => e.id === id)
    if (!ev) return
    dispatch({ type: 'event.update', targetId: id, patch })
    const { startsAt, endsAt, allDay } = ev
    offerUndo({ did: 'Changed the time of', id, title: ev.title, undo: () => dispatch({ type: 'event.update', targetId: id, patch: { startsAt, endsAt, allDay } }) })
  }
  /** How many meetings an event is one of; 1 for an event on its own. */
  const count = (ev: CalendarEvent | undefined) => (ev?.series ? snapshot.events.filter(e => e.series === ev.series).length : 1)
  /** The choice in the open pop-up, for the Delete key. */
  const scope = useRef<Scope>('one')
  /** An edit of a meeting, over the meetings chosen. */
  const saveSeries = (id: string, patch: EventPatch, which: Scope) => {
    const all = events.current, ev = all.find(e => e.id === id)
    if (!ev) return
    const { changes, stays, own } = seriesChanges(all, ev, patch, which)
    if (!changes.length) return
    const back = changes.map(c => ({ targetId: c.targetId, patch: oldValues(all.find(e => e.id === c.targetId)!, c.patch) }))
    dispatch({ type: 'event.updateMany', changes })
    const one = stays === 1
    offerUndo({
      did: changes.length > 1 || stays ? `Changed ${changes.length} meeting${changes.length === 1 ? '' : 's'} of` : 'Changed', id, title: ev.title,
      more: stays ? `; ${stays} ${one ? 'has its' : 'have their'} own ${own.join(' and ')} and ${one ? 'stays' : 'stay'}` : '',
      undo: () => dispatch({ type: 'event.updateMany', changes: back }),
    })
  }
  const removeSeries = (id: string, which: Scope) => {
    const ev = events.current.find(e => e.id === id)
    if (!ev) return
    const gone = inScope(events.current, ev, which)
    if (gone.length < 2) return remove(id)
    landAfter(id, gone.map(e => e.id))
    dispatch({ type: 'event.deleteMany', ids: gone.map(e => e.id) })
    offerUndo({ did: `Deleted ${gone.length} meetings of`, id, title: ev.title, undo: () => dispatch({ type: 'event.addMany', events: gone }) })
    setSelected(null); closeAll(false)
  }
  /** An event becomes the first meeting of a series. patch: a time changed in the same go. */
  const repeat = (id: string, patch: EventPatch | null, rule: Rule) => {
    const ev = events.current.find(e => e.id === id)
    if (!ev) return
    const first = { ...ev, ...patch }, made = meetings(first, rule)
    if ('error' in made) return
    const series = uid(), change: EventPatch = { ...patch, series }
    const more = made.times.map((t): CalendarEvent => ({ id: uid(), title: first.title, calendarId: first.calendarId, notes: first.notes ?? null, kind: first.kind, source: 'manual', series, ...t }))
    dispatch({ type: 'event.update', targetId: id, patch: change })
    dispatch({ type: 'event.addMany', events: more })
    const back = oldValues(ev, change)
    offerUndo({ did: `Added ${more.length} meetings of`, id, title: ev.title, undo: () => { dispatch({ type: 'event.deleteMany', ids: more.map(e => e.id) }); dispatch({ type: 'event.update', targetId: id, patch: back }) } })
  }
  const deleteItems = (key: string) => {
    const n = count(eventOf(key))
    if (n < 2) return [{ label: 'Delete', danger: true, leaves: true, run: () => remove(key) }]
    return ([['one', 'Delete only this one'], ['later', 'Delete this and later'], ['all', `Delete all ${n}`]] as const).map(([which, label]) => ({ label, danger: true, leaves: true, run: () => removeSeries(key, which) }))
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
    // An assignment or exam clicked with the mouse waits for a second click, which opens its form instead: no pop-up in between.
    open: (key, el, clicks) => {
      setSelected(key); clearTimeout(waiting.current)
      const show = () => setPop(p => (p && p.key === key && p.el === el ? p : { key, el, fresh: false }))
      if (!clicks || snapshot.events.some(e => e.id === key)) show()
      else if (clicks === 1) waiting.current = window.setTimeout(show, TWICE_MS)
    },
    edit: (key, el) => {
      const item = items.find(i => keyOf(i) === key)
      clearTimeout(waiting.current); setPop(null)
      if (item && item.kind !== 'event') openWork(item.kind, item.id, el)
    },
    context: (key, x, y, el) => {
      const item = items.find(i => keyOf(i) === key)
      if (!item) return
      clearTimeout(waiting.current); setSelected(key); setPop(null)
      rowMenu.block(item, x, y, el, item.kind !== 'event' ? [] : [{ label: 'Duplicate', run: () => duplicate(key, false) }, ...deleteItems(key)])
    },
    create: (start, allDay) => {
      const hidden = new Set(ui.hiddenCalendars)
      const cal = snapshot.calendars.find(c => c.id === 'cal-personal' && !hidden.has(c.id)) ?? snapshot.calendars.find(c => !hidden.has(c.id)) ?? snapshot.calendars[0]
      if (!cal) return
      const end = allDay ? addDays(start, 1) : new Date(start.getTime() + 3_600_000)
      const ev: CalendarEvent = { id: uid(), title: 'New event', startsAt: isoLocal(start), endsAt: isoLocal(end), allDay, calendarId: cal.id, notes: null, kind: 'personal', source: 'manual' }
      dispatch({ type: 'event.add', event: ev })
      setSelected(ev.id); setPop(null)
      setPending({ key: ev.id, fresh: true })
    },
  }), [selected, snapshot, items, rowMenu, ui.hiddenCalendars, dispatch])

  // Outside clicks close the floating layers and drop the selection; Esc closes; Delete (Cmd+Backspace on a Mac) removes the selected event.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      clearTimeout(waiting.current) // a press anywhere drops a pop-up still waiting; the block's own click asks again
      const t = e.target as Node
      if ((t as HTMLElement).closest?.('.cal-float')) return
      const hit = (t as HTMLElement).closest?.('[data-ek]')
      if (!hit) { setSelected(null) }
      if (pop && hit !== pop.el) setPop(null)
    }
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return // Blueprint's Settings: the calendar behind it is out of reach
      if (e.key === 'Escape' && pop) { closeAll(); return }
      if ((e.key === 'Delete' || (e.key === 'Backspace' && e.metaKey)) && selected && !typing(e.target) && !e.repeat && eventOf(selected)) {
        e.preventDefault()
        if (count(eventOf(selected)) < 2) return remove(selected)
        if (pop?.key === selected) return removeSeries(selected, scope.current) // the choice is on screen there
        // Which ones: asked beside the meeting.
        const el = findEl(selected), item = items.find(i => keyOf(i) === selected)
        if (!el || !item) return
        const r = el.getBoundingClientRect()
        rowMenu.block(item, r.left + 8, r.top + 8, el, deleteItems(selected))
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
      <Panel grow className="cal-panel">
        <div ref={panel} className="cal-wrap">
          <div className="cal-head">
            <h2 className="cal-title">{title}</h2>
            <div className="cal-ctl">
              {ui.theme === 'blueprint' ? <CalendarsDrop /> : ALL_THEMES && ui.theme === 'atrium' && <CalendarsMenu />}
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
                ? <div className="dv">{grid}<MiniMonth anchor={anchor} now={now} onPick={setAnchor} /></div>
                : grid}
            </motion.div>
          </AnimatePresence>
        </div>
      </Panel>
      <AnimatePresence>
        {pop && popItem && (
          <EventPopover key={pop.key} item={popItem} snapshot={snapshot} anchor={pop.el} fresh={pop.fresh}
            onDuplicate={patch => duplicate(pop.key, true, patch)} onDelete={which => removeSeries(pop.key, which)} onTime={setTime}
            onSeries={saveSeries} onRepeat={repeat} onScope={which => { scope.current = which }}
            onEdit={() => { if (popItem.kind !== 'event') { closeAll(false); openWork(popItem.kind, popItem.id, pop.el) } }} />
        )}
      </AnimatePresence>
    </CalCtx.Provider>
  )
}
