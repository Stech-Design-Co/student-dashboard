import { useNow, useSnapshot } from '../../data/DataProvider.tsx'
import { planView } from '../../data/plan.ts'
import { Grip } from '../icons.tsx'
import { taskName } from '../Pages/parts.tsx'
import { Panel } from '../Panel.tsx'
import '../Lists/lists.css'
import './agenda.css'

/** Today's plan from the Planner page, in its order. What's done today leaves, as it does there. */
export function AgendaPanel() {
  const { today, done } = planView(useSnapshot(), useNow())
  return (
    <Panel title="Agenda" grow className="agenda-panel">
      <div className="list-scroll">
        <ul>
          {today.map((t, i) => (
            <li key={t.ref} className="row ag">
              <button type="button" className="grip" tabIndex={-1} aria-hidden="true"><Grip /></button>
              <span className="ag-n">{i + 1}.</span>
              <span className="t1 ag-title" title={taskName(t)}>{taskName(t)}</span>
            </li>
          ))}
        </ul>
        {!today.length && <p className="t2">{done.length ? 'That’s everything for today.' : 'Nothing planned for today.'}</p>}
      </div>
    </Panel>
  )
}
