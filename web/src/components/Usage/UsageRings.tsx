import { motion, useReducedMotion } from 'motion/react'
import type { UsageView } from './UsageBars.tsx'
import { useMotion } from '../../motion.ts'

function Ring({ r, v }: { r: number; v: UsageView }) {
  const { fill } = useMotion()
  const reduce = useReducedMotion()
  const C = 2 * Math.PI * r
  return (
    <>
      <circle cx={60} cy={60} r={r} fill="none" stroke="var(--usage-track, rgba(255,255,255,.12))" strokeWidth={10} />
      <motion.circle cx={60} cy={60} r={r} fill="none" stroke={v.col} strokeWidth={10} strokeLinecap="round"
        initial={reduce ? false : { strokeDasharray: `0 ${C}` }} animate={{ strokeDasharray: `${(C * v.pct) / 100} ${C}` }}
        transition={fill} />
    </>
  )
}

/** Percent vertically centered against the two-line block of label and reset text. */
function Legend({ name, v }: { name: string; v: UsageView }) {
  return (
    <div className="ring-legend">
      <span className="ring-num">
        <span className="ring-dot" style={{ background: v.col }} aria-hidden="true" />
        <span className="ring-pct">{v.pct}%</span>
      </span>
      <div className="ring-txt">
        <div className="t1">{name} {v.word}</div>
        <div className="t2">{v.reset}</div>
      </div>
    </div>
  )
}

export function UsageRings({ session, weekly }: { session: UsageView; weekly: UsageView }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
      <svg viewBox="0 0 120 120" role="img" style={{ flex: 'none', width: '11rem', height: '11rem' }}
        aria-label={`Session ${session.pct} percent ${session.word} on the outer ring, weekly ${weekly.pct} percent ${weekly.word} on the inner ring`}>
        <g transform="rotate(-90 60 60)">
          <Ring r={52} v={session} />
          <Ring r={37} v={weekly} />
        </g>
      </svg>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.4rem', minWidth: 0, flex: 1 }}>
        <Legend name="Session" v={session} />
        <Legend name="Weekly" v={weekly} />
      </div>
    </div>
  )
}
