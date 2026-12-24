import type { Mutation, Snapshot, Status, DateTime } from './types.ts'

const setStatus = <T extends { id: string; status: Status; completedAt: DateTime | null }>(
  list: T[], id: string, status: Status, at: DateTime,
): T[] => list.map(x => (x.id === id ? { ...x, status, completedAt: status === 'completed' ? at : null } : x))

const reorder = <T extends { id: string; sortOrder: number }>(list: T[], ids: string[]): T[] => {
  const pos = new Map(ids.map((id, i) => [id, i]))
  return list.map(x => (pos.has(x.id) ? { ...x, sortOrder: pos.get(x.id)! } : x))
}

/** Pure: fold one mutation into a snapshot. Unknown targets are ignored. */
export function applyMutation(s: Snapshot, m: Mutation): Snapshot {
  switch (m.type) {
    case 'assignment.setStatus': return { ...s, assignments: setStatus(s.assignments, m.targetId, m.status, m.at) }
    case 'assignment.reorder': return { ...s, assignments: reorder(s.assignments, m.ids) }
    case 'exam.setStatus': return { ...s, exams: setStatus(s.exams, m.targetId, m.status, m.at) }
    case 'todo.add': {
      if (s.todos.some(t => t.id === m.todo.id)) return s
      const max = s.todos.reduce((a, t) => Math.max(a, t.sortOrder), -1)
      return { ...s, todos: [...s.todos, { ...m.todo, sortOrder: max + 1 }] }
    }
    case 'todo.setStatus': return { ...s, todos: setStatus(s.todos, m.targetId, m.status, m.at) }
    case 'todo.reorder': return { ...s, todos: reorder(s.todos, m.ids) }
    case 'event.add': return s.events.some(e => e.id === m.event.id) ? s : { ...s, events: [...s.events, m.event] }
    case 'event.update': {
      if (!s.events.some(e => e.id === m.targetId)) return s
      // Drop undefined keys so { notes: undefined } cannot erase a value; null is a real value.
      const patch = Object.fromEntries(Object.entries(m.patch).filter(([, v]) => v !== undefined))
      return { ...s, events: s.events.map(e => (e.id === m.targetId ? { ...e, ...patch } : e)) }
    }
    case 'plan.put': {
      const old = s.plan.find(p => p.ref === m.ref), rest = s.plan.filter(p => p.ref !== m.ref), at = rest.findIndex(p => p.ref === m.before)
      const item = { ...old, ref: m.ref, day: m.day, minutes: old?.minutes ?? null, doneAt: null }
      return { ...s, plan: at < 0 ? [...rest, item] : [...rest.slice(0, at), item, ...rest.slice(at)] }
    }
    case 'plan.remove': return { ...s, plan: s.plan.filter(p => p.ref !== m.ref) }
    case 'plan.length': return { ...s, plan: s.plan.map(p => (p.ref === m.ref ? { ...p, minutes: m.minutes } : p)) }
    case 'plan.rename': return { ...s, plan: s.plan.map(p => (p.ref === m.ref ? { ...p, title: m.title } : p)) }
    case 'todo.rename': return { ...s, todos: s.todos.map(t => (t.id === m.targetId ? { ...t, text: m.text } : t)) }
    case 'plan.setDone': return { ...s, plan: s.plan.map(p => (p.ref === m.ref ? { ...p, doneAt: m.done ? m.at : null } : p)) }
    case 'email.setStatus': return { ...s, emails: setStatus(s.emails, m.targetId, m.status, m.at) }
    case 'email.snooze': return { ...s, emails: s.emails.map(e => (e.id === m.targetId ? { ...e, snoozedUntil: m.until } : e)) }
    case 'event.delete': return s.events.some(e => e.id === m.targetId) ? { ...s, events: s.events.filter(e => e.id !== m.targetId) } : s
  }
}
