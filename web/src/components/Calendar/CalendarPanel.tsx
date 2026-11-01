import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Panel } from '../Panel.tsx'
import { Segmented, IconButton } from '../Segmented.tsx'
import { ChevronLeft, ChevronRight } from '../icons.tsx'
import { calendarItems } from '../../data/derive.ts'
import { useNow, useSnapshot, useUi } from '../../data/DataProvider.tsx'
import { addDays, addMonths, monthTitle, weekTitle } from './dates.ts'
import { WeekView } from './WeekView.tsx'
import { MonthView } from './MonthView.tsx'
import './calendar.css'

export function CalendarPanel() {
  const snapshot = useSnapshot()
  const now = useNow()
  const { ui, setCalendarView } = useUi()
  const [anchor, setAnchor] = useState<Date>(() => new Date())
  const items = useMemo(() => calendarItems(snapshot, now), [snapshot, now])
  const view = ui.calendarView
  const unit = view === 'week' ? 'week' : 'month'
  const move = (dir: 1 | -1) => setAnchor(a => (view === 'week' ? addDays(a, 7 * dir) : addMonths(a, dir)))

  return (
    <Panel grow className="cal-panel">
      <div className="cal-head">
        <h2 className="cal-title">{view === 'week' ? weekTitle(anchor) : monthTitle(anchor)}</h2>
        <div className="cal-ctl">
          <Segmented ariaLabel="Calendar view" value={view} onChange={setCalendarView}
            options={[{ id: 'month', label: 'Month', ariaLabel: 'Month' }, { id: 'week', label: 'Week', ariaLabel: 'Week' }]} />
          <IconButton label={`Previous ${unit}`} onClick={() => move(-1)}><ChevronLeft /></IconButton>
          <button type="button" className="gb" onClick={() => setAnchor(new Date(now))}>Today</button>
          <IconButton label={`Next ${unit}`} onClick={() => move(1)}><ChevronRight /></IconButton>
        </div>
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={view} className="cal-body" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
          {view === 'week' ? <WeekView anchor={anchor} items={items} now={now} /> : <MonthView anchor={anchor} items={items} now={now} />}
        </motion.div>
      </AnimatePresence>
    </Panel>
  )
}
