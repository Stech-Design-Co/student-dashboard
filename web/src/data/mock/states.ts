import type { Snapshot } from '../types.ts'

export type MockState = 'empty' | 'busy'

/** Worst cases for looking at the layout: open the page with ?state=empty or ?state=busy (also loading, error; see MockSource). */
export function withState(s: Snapshot, state: MockState): Snapshot {
  if (state === 'empty') return { ...s, assignments: [], exams: [], events: [], todos: [] }
  const long = 'Comparative analysis of thermodynamic cycle efficiency under variable ambient conditions, final revision with appendices'
  const at = (iso: string, days: number) => { const d = new Date(iso); d.setDate(d.getDate() + days); return d.toISOString() }
  const [a] = s.assignments, [t] = s.todos, [x] = s.exams
  const today = new Date(s.generatedAt)
  const slot = (h: number, m = 0) => new Date(today.getFullYear(), today.getMonth(), today.getDate(), h, m).toISOString()
  return {
    ...s,
    assignments: Array.from({ length: 60 }, (_, i) => ({ ...a, id: `busy-as-${i}`, sortOrder: i, dueAt: at(a.dueAt, i - 4),
      title: i % 7 === 1 ? long : i % 7 === 3 ? 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft' : `Problem set ${i + 1}`,
      course: i % 5 === 0 ? 'Introduction to Computational Fluid Dynamics and Heat Transfer' : a.course })),
    exams: Array.from({ length: 12 }, (_, i) => ({ ...x, id: `busy-ex-${i}`, title: i % 3 ? `Quiz ${i}` : long, startsAt: at(x.startsAt, i), endsAt: at(x.endsAt, i) })),
    todos: Array.from({ length: 25 }, (_, i) => ({ ...t, id: `busy-td-${i}`, sortOrder: i, text: i % 4 === 1 ? long : `Task ${i + 1}` })),
    events: [
      ...s.events,
      ...Array.from({ length: 6 }, (_, i) => ({ ...s.events[0], id: `busy-ov-${i}`, title: i % 2 ? long : `Overlap ${i + 1}`, calendarId: s.calendars[i % s.calendars.length].id, startsAt: slot(13, i * 10), endsAt: slot(15, i * 5) })),
      ...Array.from({ length: 6 }, (_, i) => ({ ...s.events[0], id: `busy-ad-${i}`, title: i ? `All-day ${i + 1}` : long, allDay: true, startsAt: slot(0), endsAt: at(slot(0), 1 + i % 3) })),
    ],
  }
}
