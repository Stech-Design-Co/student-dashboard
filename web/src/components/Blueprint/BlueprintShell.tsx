import { useState } from 'react'
import type { Page } from '../../App.tsx'
import { useNow, useSource } from '../../data/DataProvider.tsx'
import { AgendaPanel } from '../Agenda/AgendaPanel.tsx'
import { CalendarPanel } from '../Calendar/CalendarPanel.tsx'
import { EmailPanel } from '../Email/EmailPanel.tsx'
import { Greeting } from '../Greeting.tsx'
import { AssignmentsPanel } from '../Lists/AssignmentsPanel.tsx'
import { ExamsPanel } from '../Lists/ExamsPanel.tsx'
import { TodoPanel } from '../Lists/TodoPanel.tsx'
import { UsagePanel } from '../Usage/UsagePanel.tsx'
import { BlueprintFrame } from './BlueprintBoot.tsx'
import { BlueprintSettings } from './BlueprintSettings.tsx'
import { BlueprintTip } from './BlueprintTip.tsx'

const PAGES: { id: Page; name: string }[] = [
  { id: 'home', name: 'Home' },
  { id: 'assignments', name: 'Assignments' },
  { id: 'emails', name: 'Emails' },
  { id: 'planner', name: 'Planner' },
]

/** Blueprint's layout (design/wireframes/blueprint.html): one ruled frame, text nav on the left, panels as cells of a single grid. */
export function BlueprintShell({ page, go }: { page: Page; go: (p: Page) => void }) {
  const now = useNow()
  const offline = useSource().offline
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
          {offline && <p className="bp-offline" role="status">Offline: sample data. Your changes are saved here and will be sent later.</p>}
          <Greeting />
          <p className="bp-date">{now.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</p>
        </div>
      </aside>
      {page === 'home' ? (
        <div className="bp-grid">
          <div className="bp-c assignments"><AssignmentsPanel /></div>
          <div className="bp-c exams"><ExamsPanel /></div>
          <div className="bp-c todo"><TodoPanel /></div>
          <div className="bp-c calendar"><CalendarPanel /></div>
          <div className="bp-c emails"><EmailPanel /></div>
          <div className="bp-c usage"><UsagePanel /></div>
          <div className="bp-c agenda"><AgendaPanel /></div>
        </div>
      ) : (
        <div className="bp-msg">
          <h2 className="h">{PAGES.find(p => p.id === page)?.name}</h2>
          <p>This page isn’t built yet. Everything is on Home for now.</p>
        </div>
      )}
      <BlueprintSettings open={settings} onClose={() => setSettings(false)} />
      <BlueprintTip />
    </main>
  )
}
