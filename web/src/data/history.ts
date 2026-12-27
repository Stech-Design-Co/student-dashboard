/* What the server keeps of every change (api/README.md, "History"), and how it reads in words. */
import { fmtClock, fmtShortDate, fmtTimeRange } from './derive.ts'
import { fmtMinutes, tasks } from './plan.ts'
import type { Snapshot } from './types.ts'

export type Kind = 'assignments' | 'exams' | 'events' | 'calendars' | 'todos' | 'emails' | 'plan' | 'classes'
type Item = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
/** One item before and after one change. No before: added. No after: deleted. */
export interface Entry { id: number; at: string; kind: Kind; item: string; before: Item | null; after: Item | null }
export interface Hand { via: 'device' | 'key' | 'import' | 'undo' | 'server'; name: string }
export interface Run extends Hand { run: number; to: string; count: number; added: number; changed: number; deleted: number; done: number; entry: Entry | null }
export type Deleted = Entry & Hand
export interface Keep { days: number | null; removes: Record<string, number> }
export interface Undone { undone: number; left: { title: string; why: string }[] }

export const who = ({ via, name }: Hand): string => (via === 'device' ? `You, ${name}` : via === 'undo' ? 'You undid' : via === 'server' ? 'The dashboard' : name)

/** "20 added, 1 changed" */
export const counts = (r: Run): string => (['added', 'changed', 'done', 'deleted'] as const).filter(k => r[k]).map(k => `${r[k]} ${k}`).join(', ')

const ticked = ({ kind, before: a, after: b }: Entry) => !!a && !!b && (kind === 'plan' ? !a.doneAt && !!b.doneAt : a.status === 'todo' && b.status === 'completed')
/** The mark before an entry, and the word a screen reader hears for it. */
export const sign = (e: Entry): [string, string] => (!e.before ? ['+', 'added'] : !e.after ? ['−', 'deleted'] : ticked(e) ? ['✓', 'done'] : ['~', 'changed'])

const own = (x: Item): string | undefined => x.title || x.text || x.subject || x.name
const GONE = 'something since deleted'
/** An entry's name. A planned thing has none of its own: it's looked up in what there is now, or among the entries beside it. */
export function namer(s: Snapshot, near: Entry[] = []) {
  const listed = new Map(tasks(s).map(t => [t.ref as string, t.title]))
  return (e: Entry): string => {
    const x = (e.after ?? e.before)!
    if (e.kind !== 'plan') return own(x) ?? GONE
    const colon = e.item.indexOf(':'), kind = `${e.item.slice(0, colon)}s`, id = e.item.slice(colon + 1)
    const beside = near.find(o => o.kind === kind && o.item === id)
    return x.title || listed.get(e.item) || (beside && own((beside.after ?? beside.before)!)) || GONE
  }
}

const planDay = (day: string) => fmtShortDate(`${day}T12:00`)
const stamp = (iso: string) => `${fmtShortDate(iso)}, ${fmtClock(new Date(iso))}`
const range = (x: Item) => fmtTimeRange(new Date(x.startsAt), new Date(x.endsAt))
function time(x: Item): string {
  if (!x.allDay) return `${fmtShortDate(x.startsAt)}, ${range(x)}`
  const first = fmtShortDate(x.startsAt), last = fmtShortDate(new Date(Date.parse(x.endsAt) - 1).toISOString()) // the end is the midnight after
  return first === last ? first : `${first}–${last}`
}

const PLACE = ['sortOrder', 'next', 'place', 'ref', 'id']

/** What a change did, in words. */
export function words(e: Entry, s: Snapshot): string {
  const { kind, before: a, after: b } = e
  if (!a || !b) {
    const x = (b ?? a)!
    if (kind === 'plan') return b ? `planned for ${planDay(x.day)}` : 'taken off the plan'
    if (kind === 'assignments') return `due ${fmtShortDate(x.dueAt)}`
    if (kind === 'exams' || kind === 'events') return time(x)
    return { todos: 'to-do', emails: `email from ${x.from}`, calendars: 'calendar', classes: 'class' }[kind]
  }
  const differs = (f: string) => (f.endsWith('At') && a[f] && b[f] ? Date.parse(a[f]) !== Date.parse(b[f]) : (a[f] ?? null) !== (b[f] ?? null))
  const fields = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(f => !PLACE.includes(f) && differs(f))
  const from = <T,>(f: string, say: (v: T) => string, none: string) => `${a[f] == null ? none : say(a[f])} → ${b[f] == null ? none : say(b[f])}`
  const calendar = (id: string) => s.calendars.find(c => c.id === id)?.name ?? 'another'
  const said = fields.map(f => {
    switch (f) {
      case 'status': return b.status === 'completed' ? 'ticked' : 'unticked'
      case 'completedAt': return fields.includes('status') ? '' : 'changed'
      case 'doneAt': return b.doneAt ? (a.doneAt ? 'changed' : 'ticked') : 'unticked'
      case 'dueAt': {
        if (a.dueAt && b.dueAt && fmtShortDate(a.dueAt) === fmtShortDate(b.dueAt)) return `due ${from('dueAt', (v: string) => fmtClock(new Date(v)), '')}`
        return `due ${from('dueAt', fmtShortDate, 'no date')}`
      }
      case 'startsAt': case 'endsAt': case 'allDay':
        return !a.allDay && !b.allDay && fmtShortDate(a.startsAt) === fmtShortDate(b.startsAt) ? `time ${range(a)} → ${range(b)}` : `time ${time(a)} → ${time(b)}`
      case 'title': case 'text': case 'subject': case 'name': {
        const old = a[f] || (kind === 'plan' && namer(s)({ ...e, after: null, before: { ...a, title: null } }))
        return old ? `renamed from “${old}”` : 'renamed'
      }
      case 'course': return `class ${from('course', String, 'none')}`
      case 'location': return `room ${from('location', String, 'none')}`
      case 'notes': return 'notes'
      case 'calendarId': return `calendar ${from('calendarId', calendar, 'none')}`
      case 'snoozedUntil': return b.snoozedUntil ? `snoozed until ${stamp(b.snoozedUntil)}` : 'no longer snoozed'
      case 'day': return `planned for ${planDay(b.day)}`
      case 'minutes': return b.minutes ? `length ${fmtMinutes(b.minutes)}` : 'no length'
      default: return 'changed'
    }
  })
  return [...new Set(said.filter(Boolean))].join(', ') || 'changed'
}
