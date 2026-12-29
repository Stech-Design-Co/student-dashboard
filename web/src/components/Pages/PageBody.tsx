import { useRef, type MouseEvent } from 'react'
import { AssignmentsPage } from './AssignmentsPage.tsx'
import { DocsPage } from './DocsPage.tsx'
import { EmailsPage } from './EmailsPage.tsx'
import { HistoryPage } from './HistoryPage.tsx'
import { ImportPage } from './ImportPage.tsx'
import type { Page } from '../../App.tsx'
import { PlannerPage } from './PlannerPage.tsx'
import '../Lists/lists.css'
import './pages.css'

const BODY: Record<string, (p: { go: (p: Page) => void }) => React.JSX.Element> = { assignments: AssignmentsPage, emails: EmailsPage, planner: PlannerPage, history: HistoryPage, import: ImportPage, docs: DocsPage }

/** A click this soon after another on the same spot is the tail of a double-click (ms). */
const AGAIN_MS = 400

/** The page the nav points at. Same content in every theme; each one lays out `.pg` and its panels its own way. */
export function PageBody({ page, className, go }: { page: string; className: string; go: (p: Page) => void }) {
  const Body = BODY[page], last = useRef(-1e9)
  // Rows leave when you press their buttons, so the second half of a double-click would hit the next row.
  const once = (e: MouseEvent) => {
    const gap = e.timeStamp - last.current
    if (gap < 30) return // a label passing its click on to its checkbox
    if ((e.target as Element).closest('[data-again]')) return // the Planner's arrows: pressed fast on purpose
    last.current = e.timeStamp
    if (e.detail > 1 && gap < AGAIN_MS) { e.preventDefault(); e.stopPropagation() }
  }
  return <div className={`${className} pg ${page}-pg`} onClickCapture={once}><Body go={go} /></div>
}
