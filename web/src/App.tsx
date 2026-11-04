import { Greeting } from './components/Greeting.tsx'
import { AssignmentsPanel } from './components/Lists/AssignmentsPanel.tsx'
import { ExamsPanel } from './components/Lists/ExamsPanel.tsx'
import { TodoPanel } from './components/Lists/TodoPanel.tsx'
import { UsagePanel } from './components/Usage/UsagePanel.tsx'
import { CalendarPanel } from './components/Calendar/CalendarPanel.tsx'
import { EmailPanel } from './components/Email/EmailPanel.tsx'
import { AgendaPanel } from './components/Agenda/AgendaPanel.tsx'
import { Splitter } from './components/Splitter.tsx'
import { SettingsMenu } from './components/Settings/SettingsMenu.tsx'
import { settingsKey, useUi } from './data/DataProvider.tsx'
import { LiquidFx } from './components/LiquidFx.tsx'
import './styles/liquid.css'
import { accentHex, paneCss, paneDefault } from './components/Settings/themes.ts'
import { useEffect, useRef, useState } from 'react'
import { Segmented } from './components/Segmented.tsx'
import { ChecklistIcon, HomeIcon, MailIcon, PlannerIcon } from './components/icons.tsx'

type Page = 'home' | 'assignments' | 'emails' | 'planner'
const PAGES = [
  { id: 'home' as const, icon: <HomeIcon />, ariaLabel: 'Home' },
  { id: 'assignments' as const, icon: <ChecklistIcon />, ariaLabel: 'Assignments' },
  { id: 'emails' as const, icon: <MailIcon />, ariaLabel: 'Email Highlights' },
  { id: 'planner' as const, icon: <PlannerIcon />, ariaLabel: 'Daily task order planner' },
]
/** Column props: a saved split adds .split-set and --split (the upper panel's share); otherwise CSS defaults apply. */
const col = (cls: string, split: number | null) =>
  split === null ? { className: cls } : { className: `${cls} split-set`, style: { ['--split' as string]: String(split) } }
const LEAVE_MS = 170 // the .leaving fade in base.css (.14s) plus a frame or two, so it ends before the swap

export function App() {
  const { ui } = useUi()
  // page drives the pill (moves at once); shown is what renders, so Home's panels can fade out first.
  const [page, setPage] = useState<Page>('home')
  const [shown, setShown] = useState<Page>('home')
  const [leaving, setLeaving] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const go = (p: Page) => {
    setPage(p); clearTimeout(timer.current)
    if (p === 'home') { setLeaving(false); setShown('home') }
    else if (shown === 'home') { setLeaving(true); timer.current = window.setTimeout(() => { setShown(p); setLeaving(false) }, LEAVE_MS) }
    else setShown(p)
  }
  // Theme, backdrop and accent live on <html> so the body background and every panel pick them up.
  const t = ui.themes[settingsKey(ui.theme)]
  const paneOpacity = t.paneOpacity[t.pane] ?? paneDefault(t.pane)
  useEffect(() => {
    document.documentElement.dataset.theme = ui.theme
    document.documentElement.dataset.backdrop = t.backdrop
    document.documentElement.style.setProperty('--accent', accentHex(ui.accent))
    document.documentElement.style.setProperty('--pane', paneCss(t.pane, paneOpacity))
    // Overlays sit over the panes' blur, so they darken as opacity rises above the default and stay readable.
    const veil = Math.max(0, paneOpacity - paneDefault(t.pane)) / (100 - paneDefault(t.pane)) * 85
    document.documentElement.style.setProperty('--pane-overlay', `color-mix(in srgb, rgb(6, 8, 14) ${veil}%, ${paneCss(t.pane)})`)
    document.documentElement.style.setProperty('--gi', String(t.intensity / 100))
  }, [ui.theme, t.backdrop, ui.accent, t.pane, paneOpacity, t.intensity])
  return (
    <main className="app">
      <header className="hd">
        <Greeting />
        <div className="hd-r">
          <Segmented ariaLabel="Page" value={page} onChange={go} options={PAGES} />
          <span className="hd-sep" aria-hidden="true" />
          <SettingsMenu />
        </div>
      </header>
      {shown === 'home' ? (
        <div className={leaving ? 'page home leaving' : 'page home'}>
          <div {...col('lc', ui.leftSplit)}><AssignmentsPanel /><Splitter k="leftSplit" label="Resize assignments and exams" /><ExamsPanel /></div>
          <div {...col('cc', ui.centerSplit)}><CalendarPanel /><Splitter k="centerSplit" label="Resize calendar and email highlights" /><EmailPanel /></div>
          <aside {...col('rc', ui.rightSplit)}><UsagePanel /><AgendaPanel /><Splitter k="rightSplit" label="Resize agenda and to-do" /><TodoPanel /></aside>
        </div>
      ) : <div className="page blank" aria-label={PAGES.find(x => x.id === shown)?.ariaLabel} />}
      {ui.theme === 'liquid' && <LiquidFx />}
    </main>
  )
}
