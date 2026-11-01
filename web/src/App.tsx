import { Greeting } from './components/Greeting.tsx'
import { AssignmentsPanel } from './components/Lists/AssignmentsPanel.tsx'
import { ExamsPanel } from './components/Lists/ExamsPanel.tsx'
import { TodoPanel } from './components/Lists/TodoPanel.tsx'
import { UsagePanel } from './components/Usage/UsagePanel.tsx'
import { CalendarPanel } from './components/Calendar/CalendarPanel.tsx'

export function App() {
  return (
    <main className="app">
      <header className="hd"><Greeting /></header>
      <div className="lc"><AssignmentsPanel /><ExamsPanel /></div>
      <div className="cc"><CalendarPanel /></div>
      <aside className="rc"><UsagePanel /><TodoPanel /></aside>
    </main>
  )
}
