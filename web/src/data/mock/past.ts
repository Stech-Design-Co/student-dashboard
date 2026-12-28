import type { Assignment, PastPlan, PlanItem, Todo } from '../types.ts'
import { dayKey, planDate } from '../plan.ts'

const DAYS = 3
/** Made-up plans of the last three days, as they stood at `until`. What today's plan has from yesterday is left over there too. */
export function pastPlan(now: Date, until: Date): PastPlan {
  const today = planDate(now, 3) // sample data goes by the day's usual start
  const D = (n: number, h: number, m = 0) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + n, h, m).toISOString()
  const since = D(-DAYS, 9), base = { source: 'mock' as const }
  const ago = [1, 2, 3].find(n => until.getTime() >= Date.parse(D(-n, 12)) && until.getTime() < Date.parse(D(1 - n, 12)))
  if (!ago) return { since, plan: null }
  const day = dayKey(today, -ago)
  const work = (id: string, title: string, course: string, due: number): Assignment => ({ id, title, course, dueAt: D(due, 23, 59), status: 'todo', completedAt: null, sortOrder: 0, ...base })
  const todo = (id: string, text: string, done: string | null): Todo => ({ id, text, status: done ? 'completed' : 'todo', completedAt: done, sortOrder: 0, createdAt: D(-5, 9), ...base })
  const item = (ref: PlanItem['ref'], minutes: number | null, doneAt: string | null): PlanItem => ({ ref, day, minutes, doneAt })
  const all: Record<number, { assignments: Assignment[]; todos: Todo[]; plan: PlanItem[] }> = {
    1: {
      assignments: [work('as-1', 'Lab report', 'Physics', 1), work('as-3', 'Essay draft', 'Writing', 4)],
      todos: [todo('td-1', 'Reply to advisor email', null), todo('td-5', 'Pay phone bill', D(-1, 10, 20))],
      plan: [item('assignment:as-1', 60, D(-1, 16, 10)), item('assignment:as-3', 45, D(-1, 20, 35)), item('todo:td-1', 15, null), item('todo:td-5', null, null)],
    },
    2: {
      assignments: [work('as-0', 'Problem set 6', 'Calculus', -2)],
      todos: [todo('td-6', 'Print the lab sheets', D(-2, 9, 5)), todo('td-5', 'Pay phone bill', null)],
      plan: [item('assignment:as-0', 120, D(-2, 21, 40)), item('todo:td-6', null, null), item('todo:td-5', null, null)],
    },
    3: { assignments: [], todos: [todo('td-7', 'Clean the desk', D(-3, 18, 15))], plan: [item('todo:td-7', 30, null)] },
  }
  return { since, plan: { exams: [], emails: [], ...all[ago] } }
}
