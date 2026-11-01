import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Panel } from '../Panel.tsx'
import { Segmented, IconButton } from '../Segmented.tsx'
import { ChevronLeft, ChevronRight } from '../icons.tsx'
import { calendarItems } from '../../data/derive.ts'
import { useNow, useSnapshot, useUi } from '../../data/DataProvider.tsx'
import { addDays, addMonths, dayTitle, monthTitle, weekTitle } from './dates.ts'
import { useMotion } from '../../motion.ts'
import { WeekView } from './WeekView.tsx'
import { MonthView } from './MonthView.tsx'
import './calendar.css'

export function CalendarPanel() {
  const m = useMotion()
  const snapshot = useSnapshot()
  const now = useNow()
  const { ui, setCalendarView } = useUi()
  const [anchor, setAnchor] = useState<Date>(() => new Date())
  const items = useMemo(() => calendarItems(snapshot, now), [snapshot, now])
  const view = ui.calendarView
  const unit = view
  const move = (dir: 1 | -1) => setAnchor(a => (view === 'day' ? addDays(a, dir) : view === 'week' ? addDays(a, 7 * dir) : addMonths(a, dir)))
  const title = view === 'day' ? dayTitle(anchor) : view === 'week' ? weekTitle(anchor) : monthTitle(anchor)

  return (
    <Panel grow className="cal-panel">
      <div className="cal-head">
        <h2 className="cal-title">{title}</h2>
        <div className="cal-ctl">
          <Segmented ariaLabel="Calendar view" value={view} onChange={setCalendarView}
            options={[{ id: 'day', label: 'Day', ariaLabel: 'Day' }, { id: 'week', label: 'Week', ariaLabel: 'Week' }, { id: 'month', label: 'Month', ariaLabel: 'Month' }]} />
          <IconButton label={`Previous ${unit}`} onClick={() => move(-1)}><ChevronLeft /></IconButton>
          <motion.button type="button" className="gb" {...m.press} onClick={() => setAnchor(new Date(now))}>Today</motion.button>
          <IconButton label={`Next ${unit}`} onClick={() => move(1)}><ChevronRight /></IconButton>
        </div>
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={view} className="cal-body" initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0, transition: m.swap.enter }} exit={{ opacity: 0, transition: m.swap.exit }}>
          {view === 'month' ? <MonthView anchor={anchor} items={items} now={now} /> : <WeekView anchor={anchor} items={items} now={now} mode={view} />}
        </motion.div>
      </AnimatePresence>
    </Panel>
  )
}
