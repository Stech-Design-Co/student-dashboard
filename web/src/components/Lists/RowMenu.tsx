import { createContext, useContext, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { AnimatePresence } from 'motion/react'
import { useDispatch, useNow, useSnapshot, useUi } from '../../data/DataProvider.tsx'
import type { CalendarItem } from '../../data/derive.ts'
import { planDay, planView } from '../../data/plan.ts'
import { uid } from '../../data/storage.ts'
import type { Assignment, Exam, Ref } from '../../data/types.ts'
import { ContextMenu, type MenuItem } from '../Calendar/EventPopover.tsx'
import { useDeleteWork, useWork, type Kind } from './WorkForm.tsx'

/** from: what had the focus. row: stays lit while the menu is up. */
interface Open { n: number; /** Opened from the keyboard: the first item gets the focus. */ keys: boolean; x: number; y: number; label: string; items: MenuItem[]; from: HTMLElement; row: HTMLElement | null }
type OnRow = (e: MouseEvent<HTMLElement>) => void
interface Menus {
  work: (kind: Kind, id: string) => OnRow
  todo: (id: string) => OnRow
  /** A row of the agenda or the Planner. */
  planned: (ref: Ref) => OnRow
  email: (id: string) => OnRow
  /** A block in the calendar; own is what an event offers. */
  block: (item: CalendarItem, x: number, y: number, el: HTMLElement, own: MenuItem[]) => void
}

const MenuCtx = createContext<Menus | null>(null)
export const useRowMenu = (): Menus => useContext(MenuCtx)!
const box = (row: HTMLElement) => row.querySelector<HTMLInputElement>('input[type="checkbox"]')
/** The same key that renames from the keyboard. */
const rename = (row: HTMLElement) => (box(row) ?? row.querySelector('button'))?.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true, cancelable: true }))

/** The one right-click menu, whatever it was opened on: what it offers, and closing it. The keyboard's menu key and Shift+F10 arrive as the same event. */
export function MenuProvider({ children }: { children: ReactNode }) {
  const snapshot = useSnapshot(), dispatch = useDispatch(), now = useNow(), { ui } = useUi()
  const { openWork, offerUndo } = useWork(), removeWork = useDeleteWork()
  const [open, setOpen] = useState<Open | null>(null)
  const count = useRef(0), keys = useRef(false)
  useEffect(() => {
    const on = (e: Event) => { keys.current = e.type === 'keydown' }
    document.addEventListener('keydown', on, true); document.addEventListener('pointerdown', on, true)
    return () => { document.removeEventListener('keydown', on, true); document.removeEventListener('pointerdown', on, true) }
  }, [])

  // Rows are handed their handlers once; what a menu offers is worked out from how things stand when it opens.
  const make = () => {
    const show = (label: string, items: MenuItem[], x: number, y: number, row: HTMLElement | null, from = document.activeElement as HTMLElement) => {
      if (items.length) setOpen({ n: ++count.current, keys: keys.current, x, y, label: `Actions for ${label}`, items, row, from })
    }
    const onRow = (get: (row: HTMLElement) => [string, MenuItem[]] | null): OnRow => e => {
      const t = e.target as HTMLElement, row = e.currentTarget
      if (t.closest('input:not([type="checkbox"]), textarea, select, [contenteditable]')) return // text keeps the browser's menu
      const found = get(row)
      if (!found) return
      e.preventDefault(); e.stopPropagation()
      const r = row.getBoundingClientRect(), mouse = e.button === 2
      show(found[0], found[1], mouse ? e.clientX : r.left + 40, mouse ? e.clientY : r.bottom, row)
    }
    const view = () => planView(snapshot, now, ui)
    const today = (ref: Ref) => { const v = view(); return [...v.today, ...v.done].some(t => t.ref === ref) }
    const takeOut = (ref: Ref): MenuItem => ({ label: 'Take out of the plan', run: () => dispatch({ type: 'plan.remove', ref }) })
    const put = (ref: Ref, plus: number) => dispatch({ type: 'plan.put', ref, day: planDay(now, ui.planDayStart, plus), before: null })
    const agenda = (ref: Ref, can: boolean, add = 'Add to today’s plan'): MenuItem[] =>
      today(ref) ? [takeOut(ref)] : can ? [{ label: add, run: () => put(ref, 0) }] : []
    /** Ticked as its own box would, where the row has one. */
    const tick = (row: HTMLElement | null, done: boolean, set: () => void, [yes, no] = ['Mark done', 'Mark not done']): MenuItem =>
      ({ label: done ? no : yes, leaves: true, run: () => { const b = row && box(row); if (b) b.click(); else set() } })

    const work = (kind: Kind, id: string, row: HTMLElement | null, from?: HTMLElement): [string, MenuItem[]] | null => {
      const item: Assignment | Exam | undefined = (kind === 'exam' ? snapshot.exams : snapshot.assignments).find(x => x.id === id)
      if (!item) return null
      const done = item.status === 'completed', over = 'endsAt' in item && Date.parse(item.endsAt) <= now.getTime()
      const duplicate = () => {
        const copy = { ...item, id: uid(), source: 'manual' as const, status: 'todo' as const, completedAt: null }
        dispatch(kind === 'exam' ? { type: 'exam.add', exam: copy as Exam } : { type: 'assignment.add', assignment: copy as Assignment })
        openWork(kind, copy.id, from)
      }
      return [item.title, [
        { label: 'Edit', run: () => openWork(kind, id, from) },
        tick(row, done, () => dispatch({ type: `${kind}.setStatus`, targetId: id, status: done ? 'todo' : 'completed' })),
        ...agenda(`${kind}:${id}`, !done && !over),
        { label: 'Duplicate', run: duplicate },
        { label: 'Delete', danger: true, leaves: true, run: () => removeWork(kind, item) },
      ]]
    }
    /** Where the focus is in the row, to come back to from the form. */
    const origin = (row: HTMLElement) => (row.contains(document.activeElement) ? document.activeElement as HTMLElement : box(row) ?? undefined)

    const menus: Menus = {
      work: (kind, id) => onRow(row => work(kind, id, row, origin(row))),
      todo: id => onRow(row => {
        const item = snapshot.todos.find(x => x.id === id)
        if (!item) return null
        const done = item.status === 'completed'
        const remove = () => {
          const order = [...snapshot.todos].sort((a, b) => a.sortOrder - b.sortOrder).map(t => t.id)
          dispatch({ type: 'todo.delete', targetId: id })
          // Added back it would stand last, so the old order goes with it.
          offerUndo({ did: 'Deleted', id, title: item.text, undo: () => { dispatch({ type: 'todo.add', todo: item }); dispatch({ type: 'todo.reorder', ids: order }) } })
        }
        return [item.text, [
          { label: 'Rename', run: () => rename(row) },
          tick(row, done, () => dispatch({ type: 'todo.setStatus', targetId: id, status: done ? 'todo' : 'completed' })),
          ...agenda(`todo:${id}`, !done),
          { label: 'Delete', danger: true, leaves: true, run: remove },
        ]]
      }),
      planned: ref => onRow(row => {
        const v = view(), t = [...v.today, ...v.later, ...v.done].find(x => x.ref === ref)
        if (!t) return null
        const done = t.status === 'completed', later = v.later.includes(t), from = origin(row)
        const kind = t.kind === 'assignment' || t.kind === 'exam' ? t.kind : null
        return [t.name || t.title, [
          { label: 'Rename', run: () => rename(row) },
          tick(row, done, () => dispatch({ type: 'plan.setDone', ref, done: !done })),
          ...(done ? [] : [{ label: later ? 'Move to today' : 'Move to tomorrow', leaves: true, run: () => put(ref, later ? 0 : 1) }]),
          ...(kind ? [{ label: 'Edit', run: () => openWork(kind, t.id, from) }] : []),
          { ...takeOut(ref), leaves: true },
        ]]
      }),
      email: id => onRow(row => {
        const item = snapshot.emails.find(x => x.id === id)
        if (!item) return null
        const done = item.status === 'completed', asleep = !!item.snoozedUntil && Date.parse(item.snoozedUntil) > now.getTime()
        return [item.from, [
          tick(row, done, () => dispatch({ type: 'email.setStatus', targetId: id, status: done ? 'todo' : 'completed' }), ['Resolve', 'Reopen']),
          // Only Blueprint's emails can be dragged into the plan.
          ...(ui.theme === 'blueprint' ? agenda(`email:${id}`, !done && !asleep, 'Add to today’s plan') : []),
        ]]
      }),
      block: (item, x, y, el, own) => {
        if (item.kind === 'event') return show(item.title, own, x, y, null, el)
        const found = work(item.kind, item.id, null, el)
        if (found) show(found[0], found[1], x, y, null, el)
      },
    }
    return menus
  }
  const live = useRef(make); live.current = make
  const menus = useMemo<Menus>(() => ({
    work: (...a) => e => live.current().work(...a)(e), todo: id => e => live.current().todo(id)(e), planned: ref => e => live.current().planned(ref)(e),
    email: id => e => live.current().email(id)(e), block: (...a) => live.current().block(...a),
  }), [])

  /** Where to carry on: what had the focus, or once that has gone, the row beside it, or the panel. */
  const back = useRef<(leaves?: boolean) => void>(() => {})
  useEffect(() => {
    if (!open) return
    const { row, from } = open
    row?.setAttribute('data-lit', '')
    const li = row?.closest('li'), near = [li?.nextElementSibling, li?.previousElementSibling].map(l => l?.querySelector<HTMLElement>('input[type="checkbox"], button:not(.grip)')).find(Boolean)
    const panel = (row ?? from).closest('.panel')?.querySelector<HTMLElement>('[data-add], .wk-scroll, .mo-grid, input, button')
    back.current = leaves => requestAnimationFrame(() => {
      const at = document.activeElement
      if (at && at !== document.body && !at.closest('.cmenu')) return // focus already moved on purpose
      const gone = !from.isConnected || (leaves && !!row?.contains(from))
      ;(gone ? (near?.isConnected ? near : panel) : from)?.focus({ preventScroll: true })
    })
    const shut = () => { setOpen(null); back.current() }
    const outside = (e: Event) => { if (!(e.target instanceof Element && e.target.closest('.cmenu'))) setOpen(null) }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); shut() }
      else if (e.key === 'Tab') { e.preventDefault(); shut() }
      else if (e.key === 'Delete') shut()
    }
    const away = () => setOpen(null)
    document.addEventListener('mousedown', outside, true); document.addEventListener('keydown', key, true)
    addEventListener('scroll', outside, true); addEventListener('resize', away); addEventListener('blur', away)
    return () => {
      row?.removeAttribute('data-lit')
      document.removeEventListener('mousedown', outside, true); document.removeEventListener('keydown', key, true)
      removeEventListener('scroll', outside, true); removeEventListener('resize', away); removeEventListener('blur', away)
    }
  }, [open])

  const pick = (item: MenuItem) => { setOpen(null); item.run(); back.current(item.leaves) }

  return (
    <MenuCtx.Provider value={menus}>
      {children}
      <AnimatePresence>{open && <ContextMenu key={open.n} keys={open.keys} x={open.x} y={open.y} label={open.label} items={open.items} onPick={pick} />}</AnimatePresence>
    </MenuCtx.Provider>
  )
}
