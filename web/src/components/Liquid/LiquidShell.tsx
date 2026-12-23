import type { ReactNode } from 'react'
import { useNow, useUi } from '../../data/DataProvider.tsx'
import { AgendaPanel } from '../Agenda/AgendaPanel.tsx'
import { CalendarPanel } from '../Calendar/CalendarPanel.tsx'
import { DataNote } from '../DataNote.tsx'
import { EmailPanel } from '../Email/EmailPanel.tsx'
import { Greeting } from '../Greeting.tsx'
import { AssignmentsPanel } from '../Lists/AssignmentsPanel.tsx'
import { TodoPanel } from '../Lists/TodoPanel.tsx'
import { PageBody } from '../Pages/PageBody.tsx'
import { SettingsMenu } from '../Settings/SettingsMenu.tsx'
import { Splitter, splitCol } from '../Splitter.tsx'
import { LiquidGlass } from './LiquidGlass.tsx'
import { LiquidSidebar } from './LiquidSidebar.tsx'

export interface LiquidPage<T extends string> { id: T; name: string; icon: ReactNode; iconOn: ReactNode }

/** Liquid's layout: floating sidebar, calendar and email on the base surface, floating tray on the right. */
export function LiquidShell<T extends string>({ pages, page, shown, leaving, go, home }: { pages: LiquidPage<T>[]; page: T; shown: T; leaving: boolean; go: (p: T) => void; home: T }) {
  const { ui } = useUi()
  const now = useNow()
  const open = ui.themes.liquid.sidebarOpen
  return (
    <main className={open ? 'lq' : 'lq closed'}>
      <LiquidGlass surface={ui.themes.liquid.surface} glass={ui.themes.liquid.glass} />
      <LiquidSidebar pages={pages} page={page} go={go} />
      <div className="lq-main">
        <header className="hd">
          <div className="lq-hello">
            <Greeting />
            <span className="lq-date">{now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</span>
          </div>
          <DataNote />
          <div className="hd-r"><SettingsMenu /></div>
        </header>
        {shown === home ? (
          <div className={leaving ? 'page home lq-page leaving' : 'page home lq-page'}>
            <div {...splitCol('cc', ui.centerSplit)}><CalendarPanel /><Splitter k="centerSplit" label="Resize calendar and email highlights" /><EmailPanel /></div>
            <aside {...splitCol('rc', ui.trayTopSplit)}>
              <AssignmentsPanel />
              <Splitter k="trayTopSplit" label="Resize assignments and agenda" />
              <div {...splitCol('lq-low', ui.rightSplit)}><AgendaPanel /><Splitter k="rightSplit" label="Resize agenda and to-do" /><TodoPanel /></div>
            </aside>
          </div>
        ) : <PageBody page={shown} className="page" />}
      </div>
    </main>
  )
}
