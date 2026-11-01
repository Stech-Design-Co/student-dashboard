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
  }
}
