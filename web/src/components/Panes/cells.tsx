import type { ReactNode } from 'react'
import { AgendaPanel } from '../Agenda/AgendaPanel.tsx'
import { CalendarPanel } from '../Calendar/CalendarPanel.tsx'
import { EmailPanel } from '../Email/EmailPanel.tsx'
import { AssignmentsPanel } from '../Lists/AssignmentsPanel.tsx'
import { ExamsPanel } from '../Lists/ExamsPanel.tsx'
import { TodoPanel } from '../Lists/TodoPanel.tsx'
import { UsagePanel } from '../Usage/UsagePanel.tsx'
import type { CellId } from './layout.ts'

/** Home's panes, the same in every theme. */
export const CELLS: Partial<Record<CellId, ReactNode>> = {
  assignments: <AssignmentsPanel />, exams: <ExamsPanel />, todo: <TodoPanel />, calendar: <CalendarPanel />,
  emails: <EmailPanel />, usage: <UsagePanel />, agenda: <AgendaPanel />,
}
