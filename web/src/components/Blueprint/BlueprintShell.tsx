import { useState, type ReactNode } from 'react'
import type { Page } from '../../App.tsx'
import { useNow, useSource, useUi } from '../../data/DataProvider.tsx'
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
import { ChecklistIcon, CollapseIcon, Gear, HomeIcon, MailIcon, PlannerIcon } from '../icons.tsx'
import { BlueprintFrame } from './BlueprintBoot.tsx'
import { BlueprintPanes } from './BlueprintPanes.tsx'
import type { CellId } from './layout.ts'
import { BlueprintSettings } from './BlueprintSettings.tsx'
import { BlueprintTip } from './BlueprintTip.tsx'

const PAGES: { id: Page; name: string; icon: ReactNode }[] = [
  { id: 'home', name: 'Home', icon: <HomeIcon size={18} /> },
  { id: 'assignments', name: 'Assignments', icon: <ChecklistIcon size={18} /> },
  { id: 'emails', name: 'Emails', icon: <MailIcon size={18} /> },
  { id: 'planner', name: 'Planner', icon: <PlannerIcon size={18} /> },
]

const CELLS: Record<CellId, ReactNode> = {
  assignments: <AssignmentsPanel />, exams: <ExamsPanel />, todo: <TodoPanel />, calendar: <CalendarPanel />,
  emails: <EmailPanel />, usage: <UsagePanel />, agenda: <AgendaPanel />,
}

/** Blueprint's layout (design/wireframes/blueprint.html): one ruled frame, text nav on the left, panels as cells of a single grid. */
export function BlueprintShell({ page, go }: { page: Page; go: (p: Page) => void }) {
  const now = useNow()
  const { ui, setBlueprint } = useUi()
  const source = useSource()
  const open = ui.themes.blueprint.navOpen, fold = `${open ? 'Collapse' : 'Expand'} sidebar`
  const [settings, setSettings] = useState(false)
  return (
    <main className={open ? 'bp' : 'bp shut'}>
      <BlueprintFrame />
      <aside className="bp-side" aria-label="Sidebar">
        <div className="bp-top">
          <p className="bp-brand">[ Alex ]</p>
          <button type="button" className="bp-fold" aria-label={fold} title={fold} aria-expanded={open} onClick={() => setBlueprint({ navOpen: !open })}><CollapseIcon size={16} /></button>
        </div>
        <nav className="bp-nav" aria-label="Pages">
          {PAGES.map(p => (
            <button key={p.id} type="button" className={p.id === page ? 'on' : ''} aria-current={p.id === page ? 'page' : undefined} aria-label={p.name} title={open ? undefined : p.name} onClick={() => go(p.id)}>
              <span className="bp-ic">{p.icon}</span><span className="bp-name">{p.id === page && <span aria-hidden="true">&gt; </span>}{p.name}</span>
            </button>
          ))}
          <button type="button" aria-haspopup="dialog" aria-expanded={settings} aria-label="Settings" title={open ? undefined : 'Settings'} onClick={() => setSettings(true)}><span className="bp-ic"><Gear size={18} /></span><span className="bp-name">Settings</span></button>
        </nav>
        {/* The note about offline or refused changes needs the full width: collapsed, this says there is one. */}
        {!open && (source.offline || source.refused().length > 0) && (
          <button type="button" className="bp-alert" aria-label="Data notice, expand sidebar" title={source.offline ? 'Offline' : 'Changes not accepted'} onClick={() => setBlueprint({ navOpen: true })}>!</button>
        )}
        <div className="bp-foot">
          <DataNote />
          <Greeting />
          <p className="bp-date">{now.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</p>
        </div>
      </aside>
      {page === 'home' ? (
        <BlueprintPanes layout={ui.themes.blueprint.layout} cell={c => CELLS[c]} onLayout={layout => setBlueprint({ layout })} />
      ) : <PageBody page={page} className="bp-grid" />}
      <BlueprintSettings open={settings} onClose={() => setSettings(false)} />
      <BlueprintTip />
    </main>
  )
}
