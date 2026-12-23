import { AssignmentsPage } from './AssignmentsPage.tsx'
import { EmailsPage } from './EmailsPage.tsx'
import { PlannerPage } from './PlannerPage.tsx'
import '../Lists/lists.css'
import './pages.css'

const BODY: Record<string, () => React.JSX.Element> = { assignments: AssignmentsPage, emails: EmailsPage, planner: PlannerPage }

/** The page the nav points at. Same content in every theme; each one lays out `.pg` and its panels its own way. */
export function PageBody({ page, className }: { page: string; className: string }) {
  const Body = BODY[page]
  return <div className={`${className} pg ${page}-pg`}><Body /></div>
}
