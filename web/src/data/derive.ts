import type { Snapshot } from './types.ts'

const DAY = 86_400_000

export const startOfDay = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate())
/** Calendar-day difference b - a in local time. */
export const dayDiff = (a: Date, b: Date): number => Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / DAY)
export const dueDays = (iso: string, now: Date): number => dayDiff(now, new Date(iso))

export type DueClass = 'r' | 'y' | 'gn' | 'n'
export const dueClass = (days: number): DueClass => (days <= 2 ? 'r' : days <= 4 ? 'y' : days <= 6 ? 'gn' : 'n')
export const dueTag = (days: number): string => (days < 0 ? `-${Math.min(99, -days)}d` : `${Math.min(99, days)}d`)

/** Usage colors match the Claude desktop app's own bars (blue and yellow picked by Sid; red pending).
 *  Thresholds are Ribbon's: blue under 60% used, yellow from 60%, red from 85%. */
export const USAGE = { blue: '#257DE0', yellow: '#FBB315', red: '#e5484d' }
export const usageColor = (pctUsed: number): string => (pctUsed >= 85 ? USAGE.red : pctUsed >= 60 ? USAGE.yellow : USAGE.blue)

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export const fmtShortDate = (iso: string): string => { const d = new Date(iso); return `${MON[d.getMonth()]} ${d.getDate()}` }

const fmtTime = (d: Date, withSuffix: boolean): string => {
  const h = d.getHours(), m = d.getMinutes()
  const h12 = h % 12 === 0 ? 12 : h % 12
  const mm = m ? `:${String(m).padStart(2, '0')}` : ''
  return `${h12}${mm}${withSuffix ? (h < 12 ? ' AM' : ' PM') : ''}`
}
export const fmtClock = (d: Date): string => fmtTime(d, true)
/** "10–11:30 AM", "11 AM–1 PM" */
export const fmtTimeRange = (a: Date, b: Date): string => {
  const same = a.getHours() < 12 === b.getHours() < 12
  return `${fmtTime(a, !same)}–${fmtTime(b, true)}`
}
export const fmtDue = (iso: string): string => `Due ${fmtClock(new Date(iso))}`

export function resetText(iso: string, now: Date): string {
  const t = new Date(iso); const ms = t.getTime() - now.getTime()
  if (ms <= 0) return 'resetting'
  if (dayDiff(now, t) === 0) {
    const mins = Math.round(ms / 60_000)
    return mins < 60 ? `resets in ${mins}m` : `resets in ${Math.round(mins / 60)}h`
  }
  if (ms < 7 * DAY) return `resets ${WD[t.getDay()]}`
  return `resets ${MON[t.getMonth()]} ${t.getDate()}`
}

export interface CalendarItem {
  id: string; title: string; subtitle: string
  startsAt: Date; endsAt: Date; allDay: boolean
  cls: DueClass | 'evt'; done: boolean
  kind: 'assignment' | 'exam' | 'event'
}

const floorHour = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours())

/** Fully resolved calendar items; the calendar does no color or status math. */
export function calendarItems(s: Snapshot, now: Date): CalendarItem[] {
  const out: CalendarItem[] = []
  for (const a of s.assignments) {
    const due = new Date(a.dueAt); const st = floorHour(due)
    out.push({ id: a.id, title: a.title, subtitle: fmtDue(a.dueAt), startsAt: st, endsAt: new Date(st.getTime() + 3_600_000),
      allDay: false, cls: dueClass(dueDays(a.dueAt, now)), done: a.status === 'completed', kind: 'assignment' })
  }
  for (const e of s.exams) {
    const st = new Date(e.startsAt), en = new Date(e.endsAt)
    out.push({ id: e.id, title: e.title, subtitle: fmtTimeRange(st, en), startsAt: st, endsAt: en,
      allDay: false, cls: dueClass(dueDays(e.startsAt, now)), done: e.status === 'completed', kind: 'exam' })
  }
  for (const ev of s.events) {
    const st = new Date(ev.startsAt), en = new Date(ev.endsAt)
    out.push({ id: ev.id, title: ev.title, subtitle: ev.allDay ? '' : fmtTimeRange(st, en), startsAt: st, endsAt: en,
      allDay: ev.allDay, cls: 'evt', done: false, kind: 'event' })
  }
  return out.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
}
