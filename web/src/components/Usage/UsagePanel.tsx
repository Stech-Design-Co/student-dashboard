import { AnimatePresence, motion } from 'motion/react'
import { Panel } from '../Panel.tsx'
import { Segmented } from '../Segmented.tsx'
import { BarsIcon, GaugeIcon, RingsIcon } from '../icons.tsx'
import { useNow, useSnapshot, useUi } from '../../data/DataProvider.tsx'
import { resetText, usageColor } from '../../data/derive.ts'
import type { UsageWindow } from '../../data/types.ts'
import { UsageBars } from './UsageBars.tsx'
import type { UsageView } from './UsageBars.tsx'
import { UsageGauges } from './UsageGauges.tsx'
import { UsageRings } from './UsageRings.tsx'
import './usage.css'

const OPTIONS = [
  { id: 'bars' as const, icon: <BarsIcon />, ariaLabel: 'Bars' },
  { id: 'gauge' as const, icon: <GaugeIcon />, ariaLabel: 'Gauges' },
  { id: 'rings' as const, icon: <RingsIcon />, ariaLabel: 'Rings' },
]

function view(w: UsageWindow | undefined, now: Date): UsageView {
  const pct = Math.max(0, Math.min(100, Math.round(w?.percentUsed ?? 0)))
  return { pct, col: usageColor(pct), reset: w ? resetText(w.resetsAt, now) : '' }
}

export function UsagePanel() {
  const { usage } = useSnapshot()
  const now = useNow()
  const { ui, setUsageStyle } = useUi()
  const session = view(usage.windows.find(w => w.kind === 'five_hour'), now)
  const weekly = view(usage.windows.find(w => w.kind === 'seven_day'), now)
  const style = ui.usageStyle
  return (
    <Panel title="Claude usage" right={<Segmented small options={OPTIONS} value={style} onChange={setUsageStyle} ariaLabel="Usage display style" />}>
      <div className="uz">
        <AnimatePresence mode="wait">
          <motion.div key={style} initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}>
            {style === 'bars' && <UsageBars session={session} weekly={weekly} />}
            {style === 'gauge' && <UsageGauges session={session} weekly={weekly} />}
            {style === 'rings' && <UsageRings session={session} weekly={weekly} />}
          </motion.div>
        </AnimatePresence>
      </div>
    </Panel>
  )
}
