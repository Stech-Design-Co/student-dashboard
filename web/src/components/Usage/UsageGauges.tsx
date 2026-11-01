import type { UsageView } from './UsageBars.tsx'

const N = 80
const OFF = 'rgba(255,255,255,.18)'

function Dial({ name, v }: { name: 'Session' | 'Weekly'; v: UsageView }) {
  const lit = Math.round((v.pct / 100) * N)
  const ticks = Array.from({ length: N + 1 }, (_, i) => {
    const a = Math.PI * (1 - i / N)
    const c = Math.cos(a), s = Math.sin(a)
    return { i, x1: 80 + 56 * c, y1: 78 - 56 * s, x2: 80 + 72 * c, y2: 78 - 72 * s, on: v.pct > 0 && i <= lit }
  })
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '1.6rem' }}>
      <div className="gz">
        <svg viewBox="0 0 160 84" role="img" aria-label={`${name} usage ${v.pct} percent, ${v.reset}`}>
          {ticks.map(t => (
            <line key={t.i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} stroke={t.on ? v.col : OFF} strokeWidth={1.1} strokeLinecap="round" />
          ))}
        </svg>
        <span className="gv" aria-hidden="true">{v.pct}%</span>
      </div>
      <div><div className="t1">{name}</div><div className="t2">{v.reset}</div></div>
    </div>
  )
}

export function UsageGauges({ session, weekly }: { session: UsageView; weekly: UsageView }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
      <Dial name="Session" v={session} />
      <Dial name="Weekly" v={weekly} />
    </div>
  )
}
