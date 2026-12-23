import { motion, useReducedMotion } from 'motion/react'
import { useMotion } from '../../motion.ts'

export interface UsageView { pct: number; col: string; reset: string; word: 'used' | 'left' }

function Group({ label, v }: { label: string; v: UsageView }) {
  const { fill } = useMotion()
  const reduce = useReducedMotion()
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: '1.4rem', gap: '1.2rem' }}>
        <span className="uz-t" style={{ fontWeight: 500 }}><span className="uz-l">{label}<i> · </i></span>{v.pct}% {v.word}</span>
        <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-2)' }}>{v.reset}</span>
      </div>
      <div className="bar" aria-hidden="true">
        <motion.div className="fill" style={{ width: `${v.pct}%`, background: v.col, transformOrigin: 'left center' }}
          initial={reduce ? false : { scaleX: 0 }} animate={{ scaleX: 1 }} transition={fill} />
      </div>
    </div>
  )
}

export function UsageBars({ session, weekly }: { session: UsageView; weekly: UsageView }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2.2rem' }}>
      <Group label="Session" v={session} />
      <Group label="Weekly" v={weekly} />
    </div>
  )
}
