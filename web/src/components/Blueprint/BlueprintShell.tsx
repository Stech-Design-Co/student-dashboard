import { useState, type ReactNode } from 'react'
import type { Page } from '../../App.tsx'
import { useNow, useUi } from '../../data/DataProvider.tsx'
import { AgendaPanel } from '../Agenda/AgendaPanel.tsx'
import { CalendarPanel } from '../Calendar/CalendarPanel.tsx'
import { DataNote } from '../DataNote.tsx'
import { EmailPanel } from '../Email/EmailPanel.tsx'
import { Greeting } from '../Greeting.tsx'
import { AssignmentsPanel } from '../Lists/AssignmentsPanel.tsx'
import { ExamsPanel } from '../Lists/ExamsPanel.tsx'
import { TodoPanel } from '../Lists/TodoPanel.tsx'
import { PageBody } from '../Pages/PageBody.tsx'
import { UsagePanel } from '../Usage/UsagePanel.tsx'
import { BlueprintFrame } from './BlueprintBoot.tsx'
import { BlueprintPanes, type CellId } from './BlueprintPanes.tsx'
import { BlueprintSettings } from './BlueprintSettings.tsx'
import { BlueprintTip } from './BlueprintTip.tsx'

const PAGES: { id: Page; name: string }[] = [
  { id: 'home', name: 'Home' },
  { id: 'assignments', name: 'Assignments' },
  { id: 'emails', name: 'Emails' },
  { id: 'planner', name: 'Planner' },
]

const CELLS: Record<CellId, ReactNode> = {
  assignments: <AssignmentsPanel />, exams: <ExamsPanel />, todo: <TodoPanel />, calendar: <CalendarPanel />,
  emails: <EmailPanel />, usage: <UsagePanel />, agenda: <AgendaPanel />,
}

/** Blueprint's layout (design/wireframes/blueprint.html): one ruled frame, text nav on the left, panels as cells of a single grid. */
export function BlueprintShell({ page, go }: { page: Page; go: (p: Page) => void }) {
  const now = useNow()
  const { ui, setBlueprint } = useUi()
  const [settings, setSettings] = useState(false)
  return (
    <main className="bp">
      <BlueprintFrame />
      <aside className="bp-side" aria-label="Sidebar">
        <p className="bp-brand">[ Alex ]</p>
        <nav className="bp-nav" aria-label="Pages">
          {PAGES.map(p => (
            <button key={p.id} type="button" className={p.id === page ? 'on' : ''} aria-current={p.id === page ? 'page' : undefined} onClick={() => go(p.id)}>
              {p.id === page && <span aria-hidden="true">&gt; </span>}{p.name}
            </button>
          ))}
          <button type="button" aria-haspopup="dialog" aria-expanded={settings} onClick={() => setSettings(true)}>Settings</button>
        </nav>
        <div className="bp-foot">
          <DataNote />
          <Greeting />
          <p className="bp-date">{now.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</p>
        </div>
      </aside>
      {page === 'home' ? (
        <BlueprintPanes panes={ui.themes.blueprint.panes} cell={c => CELLS[c]} onPanes={panes => setBlueprint({ panes })} />
      ) : <PageBody page={page} className="bp-grid" />}
      <BlueprintSettings open={settings} onClose={() => setSettings(false)} />
      <BlueprintTip />
    </main>
  )
}
