import { Greeting } from './components/Greeting.tsx'
import { AssignmentsPanel } from './components/Lists/AssignmentsPanel.tsx'
import { ExamsPanel } from './components/Lists/ExamsPanel.tsx'
import { TodoPanel } from './components/Lists/TodoPanel.tsx'
import { UsagePanel } from './components/Usage/UsagePanel.tsx'
import { CalendarPanel } from './components/Calendar/CalendarPanel.tsx'
import { EmailPanel } from './components/Email/EmailPanel.tsx'
import { AgendaPanel } from './components/Agenda/AgendaPanel.tsx'
import { Splitter, splitCol as col } from './components/Splitter.tsx'
import { SettingsMenu } from './components/Settings/SettingsMenu.tsx'
import { useUi } from './data/DataProvider.tsx'
import { LiquidShell } from './components/Liquid/LiquidShell.tsx'
import '@fontsource-variable/inter/opsz.css'
import './styles/liquid.css'
import { BlueprintShell } from './components/Blueprint/BlueprintShell.tsx'
import { applyBlueprint } from './components/Blueprint/BlueprintBoot.tsx'
import './styles/blueprint.css'
import { accentHex, liquidAccentOf, paneCss, paneOpacity, surfaceOf } from './components/Settings/themes.ts'
import { useEffect, useRef, useState } from 'react'
import { Segmented } from './components/Segmented.tsx'
import { ChecklistIcon, HomeIcon, MailIcon, PlannerIcon } from './components/icons.tsx'

export type Page = 'home' | 'assignments' | 'emails' | 'planner'
const EDGES = { compact: '1.2rem', comfortable: '3rem', roomy: '5rem' }

const PAGES = [
  { id: 'home' as const, icon: <HomeIcon />, ariaLabel: 'Home' },
  { id: 'assignments' as const, icon: <ChecklistIcon />, ariaLabel: 'Assignments' },
  { id: 'emails' as const, icon: <MailIcon />, ariaLabel: 'Email Highlights' },
  { id: 'planner' as const, icon: <PlannerIcon />, ariaLabel: 'Daily task order planner' },
]
const LIQUID_PAGES = [
  { id: 'home' as const, name: 'Home', icon: <HomeIcon size={19} />, iconOn: <HomeIcon size={19} weight="fill" /> },
  { id: 'assignments' as const, name: 'Assignments', icon: <ChecklistIcon size={19} />, iconOn: <ChecklistIcon size={19} weight="fill" /> },
  { id: 'emails' as const, name: 'Email highlights', icon: <MailIcon size={19} />, iconOn: <MailIcon size={19} weight="fill" /> },
  { id: 'planner' as const, name: 'Daily planner', icon: <PlannerIcon size={19} />, iconOn: <PlannerIcon size={19} weight="fill" /> },
]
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
  const t = ui.themes.atrium
  const lq = ui.themes.liquid
  const paneLevel = t.paneLevel[t.pane]
  useEffect(() => {
    const root = document.documentElement
    if (ui.theme === 'blueprint') { applyBlueprint(ui.themes.blueprint.mode); return }
    root.dataset.theme = ui.theme
    delete root.dataset.mode
    if (ui.theme === 'liquid') {
      const surface = surfaceOf(lq.surface), accent = liquidAccentOf(lq.accent)
      delete root.dataset.backdrop
      for (const p of ['--pane', '--pane-overlay', '--gi']) root.style.removeProperty(p)
      root.style.setProperty('--accent', accent.hex)
      root.style.setProperty('--accent-ink', accent.ink)
      root.style.setProperty('--lq-base', surface.base)
      root.style.setProperty('--lq-tray', surface.tray)
      root.style.setProperty('--g', String(lq.glass / 100))
      root.style.setProperty('--edge', EDGES[lq.edges] ?? EDGES.comfortable)
      return
    }
    for (const p of ['--accent-ink', '--lq-base', '--lq-tray', '--g', '--edge']) root.style.removeProperty(p)
    document.documentElement.dataset.backdrop = t.backdrop
    document.documentElement.style.setProperty('--accent', accentHex(ui.accent))
    document.documentElement.style.setProperty('--pane', paneCss(t.pane, paneLevel))
    // Overlays sit over the panes' blur, so they darken as opacity rises above the default and stay readable.
    const veil = Math.max(0, paneOpacity(t.pane, paneLevel) - paneOpacity(t.pane)) / (100 - paneOpacity(t.pane)) * 85
    document.documentElement.style.setProperty('--pane-overlay', `color-mix(in srgb, rgb(6, 8, 14) ${veil}%, ${paneCss(t.pane)})`)
    document.documentElement.style.setProperty('--gi', String(t.intensity / 100))
  }, [ui.theme, t.backdrop, ui.accent, t.pane, paneLevel, t.intensity, lq.surface, lq.accent, lq.glass, lq.edges, ui.themes.blueprint.mode])
  if (ui.theme === 'liquid') return <LiquidShell pages={LIQUID_PAGES} page={page} shown={shown} leaving={leaving} go={go} home="home" />
  if (ui.theme === 'blueprint') return <BlueprintShell page={page} go={go} />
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
    </main>
  )
}
