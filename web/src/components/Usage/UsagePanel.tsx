import { AnimatePresence, motion } from 'motion/react'
import { Drift } from '../Blueprint/Drift.tsx'
import { Panel } from '../Panel.tsx'
import { Segmented } from '../Segmented.tsx'
import { BarsIcon, GaugeIcon, LeftIcon, RingsIcon, UsedIcon } from '../icons.tsx'
import { useNow, useSnapshot, useUi } from '../../data/DataProvider.tsx'
import { oldText, resetText, usageColor } from '../../data/derive.ts'
import type { UsageWindow } from '../../data/types.ts'
import { useMotion } from '../../motion.ts'
import { UsageBars } from './UsageBars.tsx'
import type { UsageView } from './UsageBars.tsx'
import { UsageGauges } from './UsageGauges.tsx'
import { UsageRings } from './UsageRings.tsx'
import './usage.css'

const STYLES = [
  { id: 'bars' as const, icon: <BarsIcon />, ariaLabel: 'Bars' },
  { id: 'gauge' as const, icon: <GaugeIcon />, ariaLabel: 'Gauges' },
  { id: 'rings' as const, icon: <RingsIcon />, ariaLabel: 'Rings' },
]

/** pct is what gets drawn and printed; color always keys off consumption. */
function view(w: UsageWindow | undefined, now: Date, mode: 'used' | 'left', warn: number, crit: number): UsageView {
  const used = Math.max(0, Math.min(100, Math.round(w?.percentUsed ?? 0)))
  return { pct: mode === 'left' ? 100 - used : used, col: usageColor(used, warn, crit), reset: w?.resetsAt ? resetText(w.resetsAt, now) : '', word: mode === 'left' ? 'left' : 'used' }
}

export function useUsageViews() {
  const { usage } = useSnapshot()
  const now = useNow()
  const { ui } = useUi()
  return {
    /** False until something reports usage: then no view shows a percentage. */
    connected: usage.windows.length > 0,
    /** How old the numbers are, once that matters. */
    old: usage.windows.length ? oldText(usage.updatedAt, now) : null,
    session: view(usage.windows.find(w => w.kind === 'five_hour'), now, ui.usageMode, ui.usageWarn, ui.usageCrit),
    weekly: view(usage.windows.find(w => w.kind === 'seven_day'), now, ui.usageMode, ui.usageWarn, ui.usageCrit),
  }
}

export function UsagePanel() {
  const m = useMotion()
  const { ui, setUsageStyle, setUsageMode } = useUi()
  const { session, weekly, connected, old } = useUsageViews()
  const style = ui.usageStyle
  const right = (
    <div className="usage-ctl">
      {old && <span className="uz-old">{old}</span>}
      <button type="button" className={ui.usageMode === 'left' ? 'tgl on' : 'tgl'} aria-pressed={ui.usageMode === 'left'}
        aria-label="Show remaining instead of used" title={ui.usageMode === 'left' ? 'Showing remaining' : 'Showing used'}
        onClick={() => setUsageMode(ui.usageMode === 'left' ? 'used' : 'left')}>
        {ui.usageMode === 'left' ? <LeftIcon /> : <UsedIcon />}
      </button>
      <Segmented small options={STYLES} value={style} onChange={setUsageStyle} ariaLabel="Usage display style" />
    </div>
  )
  return (
    <Panel title="Claude usage" right={right}>
      <div className="uz">
        {!connected ? <p className="uz-off">Not connected</p> : <AnimatePresence mode="wait">
          <motion.div key={`${style}-${ui.usageMode}`} initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0, transition: m.swap.enter }} exit={{ opacity: 0, transition: m.swap.exit }}>
            {style === 'bars' && <UsageBars session={session} weekly={weekly} />}
            {style === 'gauge' && <UsageGauges session={session} weekly={weekly} />}
            {style === 'rings' && <UsageRings session={session} weekly={weekly} />}
          </motion.div>
        </AnimatePresence>}
        <Drift />
      </div>
    </Panel>
  )
}
