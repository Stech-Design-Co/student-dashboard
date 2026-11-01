import { Grip } from '../icons.tsx'
import { Panel } from '../Panel.tsx'
import '../Lists/lists.css'
import './agenda.css'

// shortcut: static mock order; user-defined ordering comes later
const ORDER = ['Finish Thermo problem set', 'Email Dr. Okafor about review session', 'Statics lab write-up', 'Gym', 'Read Fluids chapter 6']

export function AgendaPanel() {
  return (
    <Panel title="Agenda" grow className="agenda-panel">
      <div className="list-scroll">
        <ul>
          {ORDER.map((t, i) => (
            <li key={t} className="row ag">
              <button type="button" className="grip" tabIndex={-1} aria-hidden="true"><Grip /></button>
              <span className="ag-n">{i + 1}.</span>
              <span className="t1 ag-title" title={t}>{t}</span>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  )
}
