import { motion, useReducedMotion } from 'motion/react'
import { useMotion } from '../../motion.ts'
import type { UsageView } from './UsageBars.tsx'

const N = 80
const R_IN = 48   // was 56; shorter gap to the number, longer slats
const R_OUT = 72
const OFF = 'rgba(255,255,255,.18)'

function Dial({ name, v }: { name: 'Session' | 'Weekly'; v: UsageView }) {
  const { fill } = useMotion()
  const reduce = useReducedMotion()
  const lit = Math.round((v.pct / 100) * N)
  const ticks = Array.from({ length: N + 1 }, (_, i) => {
    const a = Math.PI * (1 - i / N)
    const c = Math.cos(a), s = Math.sin(a)
    return { i, x1: 80 + R_IN * c, y1: 78 - R_IN * s, x2: 80 + R_OUT * c, y2: 78 - R_OUT * s, on: v.pct > 0 && i <= lit }
  })
  const total = (fill.duration ?? 0.8) * 1000
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '1.6rem' }}>
      <div className="gz">
        <svg viewBox="0 0 160 84" role="img" aria-label={`${name} usage ${v.pct} percent ${v.word}, ${v.reset}`}>
          {ticks.map(t => (
            // Unlit ticks are static; lit ticks sweep on from the left so the dial fills like the bars and rings.
            t.on && !reduce
              ? <motion.line key={t.i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} stroke={v.col} strokeWidth={1.1} strokeLinecap="round"
                  initial={{ stroke: OFF }} animate={{ stroke: v.col }} transition={{ duration: 0.12, delay: (t.i / Math.max(lit, 1)) * (total / 1000) }} />
              : <line key={t.i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} stroke={t.on ? v.col : `var(--usage-track, ${OFF})`} strokeWidth={1.1} strokeLinecap="round" />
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
