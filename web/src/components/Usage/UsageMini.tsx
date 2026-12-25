import type { RailUsage } from '../../data/DataProvider.tsx'
import type { UsageView } from './UsageBars.tsx'

function Rings({ session, weekly }: { session: UsageView; weekly: UsageView }) {
  const ring = (r: number, v: UsageView) => (
    <>
      <circle cx={22} cy={22} r={r} stroke="rgba(255,255,255,.14)" />
      <circle cx={22} cy={22} r={r} stroke={v.col} pathLength={100} strokeDasharray={`${v.pct} 100`} />
    </>
  )
  return <svg className="um-rings" viewBox="0 0 44 44" aria-hidden="true">{ring(19, session)}{ring(12.5, weekly)}</svg>
}

const Bar = ({ v, tag }: { v: UsageView; tag: string }) => (
  <span className="um-bar"><span className="um-track"><i style={{ height: `${v.pct}%`, background: v.col }} /></span><small>{tag}</small></span>
)

/** Claude usage at collapsed-sidebar size, in the form chosen in Settings. */
export function UsageMini({ form, session, weekly, connected }: { form: RailUsage; session: UsageView; weekly: UsageView; connected: boolean }) {
  if (!connected) return <span className="um-off">Not<br />connected</span>
  if (form === 'bars') return <span className="um-bars"><Bar v={session} tag="S" /><Bar v={weekly} tag="W" /></span>
  if (form === 'nums') return <span className="um-nums"><span><small>S</small>{session.pct}</span><span><small>W</small>{weekly.pct}</span></span>
  return (
    <>
      <Rings session={session} weekly={weekly} />
      {form === 'both' && <span className="um-both">{session.pct} · {weekly.pct}</span>}
    </>
  )
}
