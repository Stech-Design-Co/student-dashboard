import { useUi, type PlanPrefs } from '../../data/DataProvider.tsx'
import { Segmented } from '../Segmented.tsx'
import { Row } from './parts.tsx'

/** A two-way choice of what happens to a planned thing when the next day begins. */
function Move({ label, value, onChange }: { label: string; value: PlanPrefs['planUnfinished']; onChange: (v: PlanPrefs['planUnfinished']) => void }) {
  return <Segmented small ariaLabel={label} value={value} onChange={onChange} options={[{ id: 'roll', label: 'Roll over', ariaLabel: 'Roll over' }, { id: 'clear', label: 'Auto-clear', ariaLabel: 'Auto-clear' }]} />
}

export function PlanSection() {
  const { ui, setPlanPrefs } = useUi()
  return (
    <div className="pop-section">
      <h3 className="h">Daily plan</h3>
      <Row title="A day begins" sub="Until then it’s still the day before. Due dates and the calendar keep the real date.">
        <Segmented small ariaLabel="A day begins" value={String(ui.planDayStart)} onChange={v => setPlanPrefs({ planDayStart: v === '0' ? 0 : v === '2' ? 2 : 3 })}
          options={[{ id: '0', label: 'Midnight', ariaLabel: 'Midnight' }, { id: '2', label: '2 AM', ariaLabel: '2 AM' }, { id: '3', label: '3 AM', ariaLabel: '3 AM' }]} />
      </Row>
      <Row title="Unfinished items" sub="Roll over keeps them on the plan. Auto-clear puts them back in Pick from.">
        <Move label="Unfinished items" value={ui.planUnfinished} onChange={planUnfinished => setPlanPrefs({ planUnfinished })} />
      </Row>
      <Row title="Past due items" sub="Once something’s date has passed, this applies and not the setting above. Either way it stays in its own list.">
        <Move label="Past due items" value={ui.planPastDue} onChange={planPastDue => setPlanPrefs({ planPastDue })} />
      </Row>
    </div>
  )
}
