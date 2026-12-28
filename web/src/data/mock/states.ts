import type { Assignment, CalendarEvent, Email, Exam, Snapshot } from '../types.ts'
import { planDay } from '../plan.ts'
import { iso } from './fixtures.ts'

export type MockState = 'empty' | 'busy' | 'heavy'
export const isState = (v: string | null): v is MockState => v === 'empty' || v === 'busy' || v === 'heavy'

/** Worst cases for looking at the layout: open the page with ?state=empty, busy or heavy (also loading, error; see MockSource). */
export function withState(s: Snapshot, state: MockState): Snapshot {
  if (state === 'empty') return { ...s, assignments: [], exams: [], events: [], todos: [], emails: [], plan: [] }
  if (state === 'heavy') return heavy(s)
  const long = 'Comparative analysis of thermodynamic cycle efficiency under variable ambient conditions, final revision with appendices'
  const at = (iso: string, days: number) => { const d = new Date(iso); d.setDate(d.getDate() + days); return d.toISOString() }
  const [a] = s.assignments, [t] = s.todos, [x] = s.exams
  const today = new Date(s.generatedAt)
  const slot = (h: number, m = 0) => new Date(today.getFullYear(), today.getMonth(), today.getDate(), h, m).toISOString()
  const ids = [0, 1, 3, 4, 5, 6, 7, 8]
  return {
    ...s,
    emails: Array.from({ length: 80 }, (_, i) => ({ ...s.emails[i % 6], id: `busy-m-${i}`, need: i % 5 === 1 ? long : s.emails[i % 6].need, from: i % 9 === 2 ? 'The Office of Undergraduate Academic Integrity and Student Conduct' : s.emails[i % 6].from })),
    plan: [...ids.map(i => ({ ref: `assignment:busy-as-${i}` as const, day: planDay(today, 3, i === 8 ? -6 : 0), minutes: i * 30 || null, doneAt: null })), ...[1, 5, 9].map(i => ({ ref: `todo:busy-td-${i}` as const, day: planDay(today, 3, 1), minutes: null, doneAt: null })), { ref: 'exam:busy-ex-3' as const, day: planDay(today, 3), minutes: null, doneAt: null }],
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

/** A full 16-credit semester, week 9 of 15: five classes, 80 assignments, 12 exams and 400 events. */
function heavy(s: Snapshot): Snapshot {
  const now = new Date(s.generatedAt), D = (n: number, h = 0, m = 0) => iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, h, m))
  const week0 = -now.getDay() - 8 * 7, src = 'mock' as const // the Sunday the semester began, in days from now
  const courses = [
    { name: 'Thermodynamics', days: [1, 3, 5], h: 9, work: ['Problem set', 'Reading quiz'] }, { name: 'Fluid Mechanics', days: [2, 4], h: 11, work: ['Problem set', 'Lab write-up'] },
    { name: 'Differential Equations', days: [1, 3, 5], h: 11, work: ['Homework', 'WebAssign'] }, { name: 'Design Studio', days: [2, 4], h: 14, work: ['Sketches', 'Design review'] }, { name: 'Technical Writing', days: [1, 3], h: 14, work: ['Reading response', 'Draft'] },
  ]
  const state = (day: number, i: number) => (day < 0 && i % 17 !== 3 ? { status: 'completed' as const, completedAt: D(day, 20) } : { status: 'todo' as const, completedAt: null })
  const assignments = Array.from({ length: 80 }, (_, i): Assignment => {
    const c = courses[i % 5], n = Math.floor(i / 5), day = week0 + Math.floor((n * 15) / 16) * 7 + 1 + (i * 3) % 5
    return { id: `hv-as-${i}`, title: `${c.work[n % 2]} ${Math.floor(n / 2) + 1}`, course: c.name, dueAt: D(day, 23, 59), sortOrder: i, source: src, ...state(day, i) }
  })
  const exams = Array.from({ length: 12 }, (_, i): Exam => {
    const day = week0 + [4, 9, 14][Math.floor(i / 4)] * 7 + 1 + i % 4
    return { id: `hv-ex-${i}`, title: i < 8 ? `Midterm ${Math.floor(i / 4) + 1}` : 'Final exam', course: courses[i % 4].name, startsAt: D(day, 18), endsAt: D(day, 20), location: null, source: src, ...state(day, 0) }
  })
  const slots = [...courses.flatMap(c => c.days.map(d => ({ title: c.name, d, h: c.h, cal: 0 }))),
    ...[1, 2, 4, 6].map(d => ({ title: 'Gym', d, h: 17, cal: 2 })), ...[1, 3, 5].map(d => ({ title: 'Lunch with the team', d, h: 12, cal: 1 })), ...[2, 4, 0].map(d => ({ title: 'Robotics club', d, h: 19, cal: 3 })),
    ...[0, 3].map(d => ({ title: 'Study group', d, h: 20, cal: 1 })), { title: 'Office hours', d: 5, h: 15, cal: 0 }, { title: 'Call home', d: 0, h: 16, cal: 1 }, { title: 'Groceries', d: 6, h: 11, cal: 1 }]
  const events = Array.from({ length: 400 }, (_, i): CalendarEvent => {
    const e = slots[i % slots.length], day = week0 + Math.floor(i / slots.length) * 7 + e.d
    return { id: `hv-ev-${i}`, title: e.title, startsAt: D(day, e.h, 5), endsAt: D(day, e.h, 55), allDay: false, calendarId: s.calendars[e.cal].id, notes: null, kind: e.cal ? 'personal' : 'class', source: src }
  })
  const emails = Array.from({ length: 24 }, (_, i): Email => ({ ...s.emails[i % 6], id: i < 6 ? s.emails[i].id : `hv-m-${i}`, ...(i > 11 ? { status: 'completed' as const, completedAt: D(-i, 9) } : {}) }))
  const open = assignments.filter(a => a.status === 'todo')
  const plan = open.slice(0, 6).map((a, i) => ({ ref: `assignment:${a.id}` as const, day: planDay(now, 3, i ? (i > 4 ? 1 : 0) : -1), minutes: [30, 60, null, 90, 45, null][i], doneAt: null }))
  return { ...s, assignments, exams, events, emails, plan }
}
