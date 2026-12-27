import type { Mutation } from './types.ts'
import { heldBack, keepDamaged, readJson, writeJson } from './storage.ts'

/* Mutation logs in localStorage. Storage is the truth, not a copy in memory: every open tab shares it,
   so a tab adds to what is there now instead of writing back what it read when it opened. */

const str = (v: unknown) => typeof v === 'string'
const ref = (v: unknown) => str(v) && /^(assignment|exam|todo|email):./.test(v as string)
const date = (v: unknown) => str(v) && !Number.isNaN(Date.parse(v as string))
const list = <T,>(v: unknown, ok: (x: T) => unknown) => Array.isArray(v) && v.length > 0 && v.every(x => !!x && ok(x as T))
/* eslint-disable @typescript-eslint/no-explicit-any */
const newEvent = (e: any) => str(e?.id) && str(e.title) && date(e.startsAt) && date(e.endsAt)
const eventPatch = (p: any) => !!p && typeof p === 'object' && ['startsAt', 'endsAt'].every(k => p[k] === undefined || date(p[k])) && (p.title === undefined || str(p.title))

/** Enough of contracts/mutation.schema.json that applying it and drawing the result can't throw. */
export function isMutation(v: unknown): v is Mutation {
  const m = v as Record<string, any> | null // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!m || typeof m !== 'object' || !str(m.mid) || !date(m.at)) return false
  switch (m.type) {
    case 'assignment.setStatus': case 'exam.setStatus': case 'todo.setStatus': case 'email.setStatus': return str(m.targetId) && str(m.status)
    case 'assignment.reorder': case 'todo.reorder': return Array.isArray(m.ids) && m.ids.every(str)
    case 'assignment.add': return str(m.assignment?.id) && str(m.assignment.title) && str(m.assignment.course) && str(m.assignment.status) && date(m.assignment.dueAt)
    case 'exam.add': return str(m.exam?.id) && str(m.exam.title) && str(m.exam.course) && str(m.exam.status) && date(m.exam.startsAt) && date(m.exam.endsAt)
    case 'assignment.update': case 'exam.update': return str(m.targetId) && !!m.patch && typeof m.patch === 'object' && ['dueAt', 'startsAt', 'endsAt'].every(k => m.patch[k] === undefined || date(m.patch[k])) && ['title', 'course'].every(k => m.patch[k] === undefined || str(m.patch[k]))
    case 'todo.add': return str(m.todo?.id) && str(m.todo.text)
    case 'event.add': return newEvent(m.event)
    case 'event.update': return str(m.targetId) && eventPatch(m.patch)
    case 'event.addMany': return list(m.events, newEvent)
    case 'event.updateMany': return list(m.changes, (c: any) => str(c.targetId) && eventPatch(c.patch))
    case 'event.deleteMany': return list(m.ids, str)
    case 'calendar.add': return str(m.calendar?.id) && str(m.calendar.name) && str(m.calendar.color)
    case 'calendar.update': return str(m.targetId) && !!m.patch && typeof m.patch === 'object' && ['name', 'color'].every(k => m.patch[k] === undefined || str(m.patch[k]))
    case 'calendar.delete': return str(m.targetId) && (m.events === 'delete' || m.events === 'move')
    case 'event.delete': case 'assignment.delete': case 'exam.delete': case 'todo.delete': return str(m.targetId)
    case 'email.snooze': return str(m.targetId) && (m.until === null || date(m.until))
    case 'plan.put': return ref(m.ref) && /^\d{4}-\d\d-\d\d$/.test(m.day) && date(m.day) && (m.before === null || ref(m.before))
    case 'plan.remove': return ref(m.ref)
    case 'plan.length': return ref(m.ref) && (m.minutes === null || Number.isInteger(m.minutes))
    case 'plan.rename': return ref(m.ref) && (m.title === null || str(m.title))
    case 'todo.rename': return str(m.targetId) && str(m.text) && m.text.trim() !== ''
    case 'class.add': case 'class.remove': return str(m.name) && m.name.trim() !== ''
    case 'class.rename': return str(m.from) && str(m.to) && m.to.trim() !== ''
    case 'plan.setDone': return ref(m.ref) && typeof m.done === 'boolean'
    default: return false
  }
}

/** The readable mutations. If some aren't, the whole original is set aside first. */
export function readLog(key: string): Mutation[] {
  const v = readJson<unknown>(key, [])
  const good = Array.isArray(v) ? v.filter(isMutation) : []
  if (!Array.isArray(v) || good.length < v.length) { keepDamaged(key); writeJson(key, good) }
  return good
}

// ponytail: read-then-write isn't locked across tabs; navigator.locks if two tabs ever save in the same millisecond.
/** False when it isn't on disk yet (see writeJson). */
export function appendLog(key: string, m: Mutation): boolean {
  const log = readLog(key), have = new Set(log.map(x => x.mid)), disk = heldBack(key)
  return writeJson(key, [...log.filter(x => x.mid !== m.mid), ...(disk ? parse(disk).filter(x => !have.has(x.mid)) : []), m])
}

const parse = (raw: string): Mutation[] => {
  try { const v: unknown = JSON.parse(raw); return Array.isArray(v) ? v.filter(isMutation) : [] } catch { return [] }
}

/** Calls back with the log after another tab changes it. Returns the unsubscribe. */
export function watchLog(key: string, onChange: (log: Mutation[]) => void): () => void {
  const on = (e: StorageEvent) => {
    if (e.key === key && e.newValue) onChange(parse(e.newValue))
  }
  addEventListener('storage', on)
  return () => removeEventListener('storage', on)
}
