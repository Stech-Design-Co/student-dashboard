import type { CalendarEvent, EventPatch } from '../../data/types.ts'
import { unread } from '../Fields/parse.ts'
import { addDays, isoLocal } from './dates.ts'

/** The time form's fields, as its date ("2026-11-04") and time ("14:30") fields give them (Fields/parse.ts). All-day: endDate is the last day. */
export interface TimeDraft { allDay: boolean; startDate: string; startTime: string; endDate: string; endTime: string
  /** The last complete start, while the start is half typed. */
  lastStart?: number }

const p2 = (n: number) => String(n).padStart(2, '0')
export const dateStr = (d: Date) => `${String(d.getFullYear()).padStart(4, '0')}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
export const timeStr = (d: Date) => `${p2(d.getHours())}:${p2(d.getMinutes())}`
export const local = (date: string, time = '00:00') => {
  const [y, m, d] = date.split('-').map(Number), [h, min] = time.split(':').map(Number)
  return new Date(y, m - 1, d, h, min)
}

export function toDraft(ev: CalendarEvent): TimeDraft {
  const a = new Date(ev.startsAt), b = new Date(ev.endsAt)
  if (!ev.allDay) return { allDay: false, startDate: dateStr(a), startTime: timeStr(a), endDate: dateStr(b), endTime: timeStr(b) }
  const last = addDays(b, -1)
  return { allDay: true, startDate: dateStr(a), startTime: '09:00', endDate: dateStr(last < a ? a : last), endTime: '10:00' }
}

// Clock time as if every day had 24 hours, so moving an event across a clock change keeps the times you see.
const wall = (date: string, time: string) => Date.parse(`${date}T${time}:00Z`)

/** The draft with some fields changed. Moving the start moves the end along. */
export function editDraft(d: TimeDraft, patch: Partial<TimeDraft>): TimeDraft {
  const next = { ...d, ...patch }
  if (patch.allDay === true && !unread(d.endDate) && d.endTime === '00:00' && d.endDate > d.startDate) next.endDate = new Date(wall(d.endDate, '00:00') - 86_400_000).toISOString().slice(0, 10)
  if (patch.allDay === false && d.allDay && !unread(d.endDate) && d.endTime === '00:00') next.endDate = new Date(wall(d.endDate, '00:00') + 86_400_000).toISOString().slice(0, 10)
  if (patch.startDate !== undefined || patch.startTime !== undefined) {
    const was = wall(d.startDate, d.startTime), before = Number.isNaN(was) ? d.lastStart ?? NaN : was
    const start = wall(next.startDate, next.startTime), end = wall(d.endDate, d.endTime) + start - before
    if (Number.isNaN(start)) next.lastStart = before
    if (!Number.isNaN(end)) { const iso = new Date(end).toISOString(); next.endDate = iso.slice(0, 10); next.endTime = iso.slice(11, 16) }
  }
  return next
}

/** The change to save, null when nothing changed, or what's wrong with the draft in plain words. ev: the event as it was when the form opened. */
export function readDraft(d: TimeDraft, ev: CalendarEvent): { patch: EventPatch | null } | { error: string } {
  const was = toDraft(ev)
  if ((Object.keys(was) as (keyof TimeDraft)[]).every(k => d[k] === was[k])) return { patch: null }
  if ([d.startDate, d.endDate, ...(d.allDay ? [] : [d.startTime, d.endTime])].some(unread)) return { error: 'Can’t read that. Try dates like Dec 28 and times like 7:45 PM.' }
  if (!d.startDate || !d.endDate || (!d.allDay && (!d.startTime || !d.endTime))) return { error: 'Fill in every date and time.' }
  if ([d.startDate, d.endDate].some(x => x < '1970' || x >= '2100')) return { error: 'Check the year.' }
  let startsAt: string, endsAt: string
  if (d.allDay) {
    if (d.endDate < d.startDate) return { error: 'The last day is before the first.' }
    startsAt = isoLocal(local(d.startDate)); endsAt = isoLocal(addDays(local(d.endDate), 1))
  } else {
    const start = local(d.startDate, d.startTime)
    // Ending at 12 AM on the day it starts can only mean the midnight after.
    const end = d.endDate === d.startDate && d.endTime === '00:00' ? addDays(local(d.endDate), 1) : local(d.endDate, d.endTime)
    if (timeStr(start) !== d.startTime || timeStr(end) !== d.endTime) return { error: 'That time doesn’t exist: the clocks skip ahead that day.' }
    // An untouched end keeps its exact moment: in autumn, 1:30 happens twice.
    const kept = !ev.allDay
    startsAt = kept && d.startDate === was.startDate && d.startTime === was.startTime ? ev.startsAt : isoLocal(start)
    endsAt = kept && d.endDate === was.endDate && d.endTime === was.endTime ? ev.endsAt : isoLocal(end)
    if (Date.parse(endsAt) <= Date.parse(startsAt)) return { error: 'The end must be after the start. If it ends after midnight, change the end date.' }
  }
  const same = d.allDay === ev.allDay && Date.parse(startsAt) === Date.parse(ev.startsAt) && Date.parse(endsAt) === Date.parse(ev.endsAt)
  return { patch: same ? null : { startsAt, endsAt, allDay: d.allDay } }
}
