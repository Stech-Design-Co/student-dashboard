import { Greeting } from './components/Greeting.tsx'
import { AssignmentsPanel } from './components/Lists/AssignmentsPanel.tsx'
import { ExamsPanel } from './components/Lists/ExamsPanel.tsx'
import { TodoPanel } from './components/Lists/TodoPanel.tsx'
import { UsagePanel } from './components/Usage/UsagePanel.tsx'
import { CalendarPanel } from './components/Calendar/CalendarPanel.tsx'
import { Splitter } from './components/Splitter.tsx'
import { SettingsMenu } from './components/Settings/SettingsMenu.tsx'
import { settingsKey, useUi } from './data/DataProvider.tsx'
import { LiquidFx } from './components/LiquidFx.tsx'
import './styles/liquid.css'
import { accentHex, paneCss } from './components/Settings/themes.ts'
import { useEffect } from 'react'

export function App() {
  const { ui } = useUi()
  // Theme, backdrop and accent live on <html> so the body background and every panel pick them up.
  const t = ui.themes[settingsKey(ui.theme)]
  useEffect(() => {
    document.documentElement.dataset.theme = ui.theme
    document.documentElement.dataset.backdrop = t.backdrop
    document.documentElement.style.setProperty('--accent', accentHex(ui.accent))
    document.documentElement.style.setProperty('--pane', paneCss(t.pane))
    document.documentElement.style.setProperty('--gi', String(t.intensity / 100))
  }, [ui.theme, t.backdrop, ui.accent, t.pane, t.intensity])
  return (
    <main className="app">
      <header className="hd"><Greeting /><SettingsMenu /></header>
      <div className={ui.leftSplit === null ? 'lc' : 'lc split-set'} style={ui.leftSplit === null ? undefined : { ['--split' as string]: `${ui.leftSplit}%` }}><AssignmentsPanel /><Splitter /><ExamsPanel /></div>
      <div className="cc"><CalendarPanel /></div>
      <aside className="rc"><UsagePanel /><TodoPanel /></aside>
      {ui.theme === 'liquid' && <LiquidFx />}
    </main>
  )
}
