import { useReducedMotion, type Transition } from 'motion/react'
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react'

interface Props { open: boolean; transition: Transition; closeDelay?: number; className?: string; children: ReactNode }

/**
 * Height fold that follows its content live: a CSS grid row going 0fr <-> 1fr. Motion's
 * `height: 'auto'` resolves its target once, when the animation starts, so rows landing while it
 * runs are cut off and then snap in at the end (sampled: a 111px one-frame jump of the panel
 * edge); a JS fold that re-read the content height each frame flickered while rows inside were
 * being measured by their own animations. The grid track is resolved by layout itself, every
 * frame. The curve is the given spring, sampled into a CSS linear() easing.
 * Closed content stays mounted but is visibility:hidden (out of the tab order and a11y tree).
 */
export function Collapse({ open, transition, closeDelay = 0, className, children }: Props) {
  const curve = useMemo(() => springCss(transition), [transition])
  // overflow is clipped only while folding, so focus rings inside show once it is open.
  const [settled, setSettled] = useState(open)
  const [was, setWas] = useState(open)
  if (was !== open) { setWas(open); setSettled(false) }
  // Under reduced motion base.css drops CSS transitions, so no transitionend arrives.
  if (useReducedMotion() && open && !settled) setSettled(true)
  const style = { '--fold-dur': `${curve.ms}ms`, '--fold-ease': curve.ease, '--fold-delay': `${closeDelay}ms` } as CSSProperties
  return (
    <div className={`fold${open ? ' open' : ''}${settled ? ' settled' : ''}${className ? ' ' + className : ''}`} style={style}
      onTransitionEnd={e => { if (e.target === e.currentTarget && e.propertyName === 'grid-template-rows') setSettled(true) }}>
      <div className="fold-in">{children}</div>
    </div>
  )
}

type Spring = { stiffness?: number; damping?: number; mass?: number }

/** Simulate a spring 0 -> 1 and sample it as a CSS linear() easing plus its settle time. */
function springCss(t: Transition): { ms: number; ease: string } {
  const { stiffness = 320, damping = 32, mass = 1 } = t as Spring
  let x = 0, v = 0, step = 0
  const dt = 0.001, pts: [number, number][] = []
  while (step < 2000 && !(Math.abs(1 - x) < 0.001 && Math.abs(v) < 0.01)) {
    v += ((stiffness * (1 - x) - damping * v) / mass) * dt; x += v * dt; step++
    if (step % 10 === 0) pts.push([step, x])
  }
  const ease = `linear(0, ${pts.map(([s, y]) => `${y.toFixed(4)} ${((s / step) * 100).toFixed(1)}%`).join(', ')}, 1)`
  return { ms: step, ease }
}
