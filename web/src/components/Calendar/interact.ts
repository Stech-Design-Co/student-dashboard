import { createContext, useContext } from 'react'
import type { CalendarItem } from '../../data/derive.ts'

/** What a click, right-click or double-click on the calendar does. Provided by CalendarPanel. */
export interface CalInteract {
  /** Selected item key (eventId for events, id for assignments/exams), or null. */
  selected: string | null
  /** Click on a block or chip: select it and open its popover. clicks: 0 from the keyboard. */
  open: (key: string, el: HTMLElement, clicks: number) => void
  /** Double-click on an assignment or exam: its form. */
  edit: (key: string, el: HTMLElement) => void
  /** Right-click on a block or chip: select it and open the context menu at the pointer. */
  context: (key: string, x: number, y: number, el: HTMLElement) => void
  /** Double-click on an empty slot. */
  create: (start: Date, allDay: boolean) => void
}

export const CalCtx = createContext<CalInteract | null>(null)
export const useInteract = (): CalInteract => { const c = useContext(CalCtx); if (!c) throw new Error('CalCtx missing'); return c }

/** The identity selection and popovers use: one key per event, even for multi-day parts. */
export const keyOf = (i: CalendarItem): string => i.eventId ?? i.id

/** Props shared by every clickable block/chip: selection ring, popover on click, menu on right-click. */
export function hitProps(ix: CalInteract, i: CalendarItem) {
  const key = keyOf(i)
  return {
    'data-ek': key,
    'aria-haspopup': 'dialog' as const,
    'data-sel': ix.selected === key ? '' : undefined,
    onClick: (e: React.MouseEvent<HTMLElement>) => { e.stopPropagation(); ix.open(key, e.currentTarget, e.detail) },
    onDoubleClick: (e: React.MouseEvent<HTMLElement>) => { e.stopPropagation(); if (i.kind !== 'event') ix.edit(key, e.currentTarget) },
    onContextMenu: (e: React.MouseEvent<HTMLElement>) => { e.preventDefault(); e.stopPropagation(); ix.context(key, e.clientX, e.clientY, e.currentTarget) },
    style: i.color ? ({ '--cc': i.color } as React.CSSProperties) : undefined,
  }
}
