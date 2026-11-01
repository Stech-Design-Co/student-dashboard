import { motion } from 'motion/react'
import type { UsageView } from './UsageBars.tsx'
import { fill } from '../../motion.ts'

function Ring({ r, v }: { r: number; v: UsageView }) {
  const C = 2 * Math.PI * r
  return (
    <>
      <circle cx={60} cy={60} r={r} fill="none" stroke="rgba(255,255,255,.12)" strokeWidth={10} />
      <motion.circle cx={60} cy={60} r={r} fill="none" stroke={v.col} strokeWidth={10} strokeLinecap="round"
        initial={{ strokeDasharray: `0 ${C}` }} animate={{ strokeDasharray: `${(C * v.pct) / 100} ${C}` }}
        transition={fill} />
    </>
  )
}

function Legend({ name, v }: { name: string; v: UsageView }) {
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.6rem' }}>
        <span style={{ fontSize: '2.1rem', fontWeight: 300, lineHeight: 1 }}>{v.pct}%</span>
        <span className="t1" style={{ fontSize: '1.3rem' }}>{name} {v.word}</span>
      </div>
      <div className="t2">{v.reset}</div>
    </div>
  )
}

export function UsageRings({ session, weekly }: { session: UsageView; weekly: UsageView }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '1.6rem' }}>
      <svg viewBox="0 0 120 120" role="img" style={{ flex: 'none', width: '14.4rem', height: '14.4rem' }}
        aria-label={`Session ${session.pct} percent ${session.word} on the outer ring, weekly ${weekly.pct} percent ${weekly.word} on the inner ring`}>
        <g transform="rotate(-90 60 60)">
          <Ring r={52} v={session} />
          <Ring r={37} v={weekly} />
        </g>
      </svg>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem', minWidth: 0 }}>
        <Legend name="Session" v={session} />
        <Legend name="Weekly" v={weekly} />
      </div>
    </div>
  )
}
