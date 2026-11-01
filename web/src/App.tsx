import { Greeting } from './components/Greeting.tsx'
import { AssignmentsPanel } from './components/Lists/AssignmentsPanel.tsx'
import { ExamsPanel } from './components/Lists/ExamsPanel.tsx'
import { TodoPanel } from './components/Lists/TodoPanel.tsx'
import { UsagePanel } from './components/Usage/UsagePanel.tsx'
import { CalendarPanel } from './components/Calendar/CalendarPanel.tsx'
import { SettingsMenu } from './components/Settings/SettingsMenu.tsx'
import { useUi } from './data/DataProvider.tsx'
import { accentHex, paneCss } from './components/Settings/themes.ts'
import { useEffect } from 'react'

export function App() {
  const { ui } = useUi()
  // Theme and accent live on <html> so the body background and every panel pick them up.
  useEffect(() => {
    document.documentElement.dataset.theme = ui.theme
    document.documentElement.style.setProperty('--accent', accentHex(ui.accent))
    document.documentElement.style.setProperty('--pane', paneCss(ui.pane))
  }, [ui.theme, ui.accent, ui.pane])
  return (
    <main className="app">
      <header className="hd"><Greeting /><SettingsMenu /></header>
      <div className="lc"><AssignmentsPanel /><ExamsPanel /></div>
      <div className="cc"><CalendarPanel /></div>
      <aside className="rc"><UsagePanel /><TodoPanel /></aside>
    </main>
  )
}
