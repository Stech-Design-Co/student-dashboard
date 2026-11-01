// List-local motion built from the active theme's profile (src/motion.ts). Kept here, not in
// motion.ts, because only the lists use it.
import { useMemo, useRef } from 'react'
import type { Transition } from 'motion/react'
import { useMotion } from '../../motion.ts'

type Spring = { stiffness?: number; damping?: number; mass?: number }

/**
 * The profile's expand spring with its bounce removed. Row heights drive the panel edge and the
 * sibling panel below, so they must not overshoot: an under-damped spring collapsing to 0 dips
 * below 0 for a frame (an invalid height, the row flashes back to full size) and a growing panel
 * edge would wobble. Same stiffness and mass, damping raised to critical.
 */
const critical = (t: Transition): Transition => {
  const { stiffness = 320, mass = 1, damping = 0 } = t as Spring
  return { type: 'spring', stiffness, mass, damping: Math.max(damping, 2 * Math.sqrt(stiffness * mass)) }
}

/**
 * Props for a list row (motion.li). Rows stay in normal flow while they enter and leave
 * (no popLayout): the leaving row's height closes to 0 so the rows below glide up and the panel
 * edge follows frame by frame. Open rows that can be reordered also take `layout`, gated by
 * useReorderKey so it never fires on a membership change.
 */
export function useListMotion() {
  const m = useMotion()
  return useMemo(() => build(m.row, m.expand), [m.row, m.expand])
}

function build(r: ReturnType<typeof useMotion>['row'], expand: Transition) {
  const { initial, animate, exit, transition } = r
  const { layout, ...tween } = transition as Transition & { layout?: Transition }
  const reflow = critical(layout ?? expand)
  const row = {
    initial: { ...initial, height: 0, overflow: 'hidden' },
    animate: { ...animate, height: 'auto', transitionEnd: { overflow: 'visible' } },
    // pointerEvents: a collapsing row cannot be clicked again (it is already in the other list).
    exit: { ...exit, height: 0, overflow: 'hidden', pointerEvents: 'none' },
    transition: { ...tween, height: reflow, layout: layout ?? expand },
  }
  /** Done count: a quick scale + accent flash when a row lands in Done. */
  const pulse: Transition = { duration: 0.3, times: [0, 0.35, 1], ease: (tween as { ease?: Transition['ease'] }).ease ?? 'easeOut' }
  return { row, reflow, pulse }
}

/**
 * layoutDependency for reorderable rows: changes only when the same rows change order (drag or
 * arrow keys), never when a row enters or leaves. A layout measurement taken while row heights
 * are animating projects the in-flight boxes as scale transforms, which squashes entering rows
 * and then snaps them to full height when the projection ends (seen in frame sampling).
 */
export function useReorderKey(ids: readonly string[]): number {
  const joined = ids.join()
  const r = useRef({ joined, sorted: [...ids].sort().join(), key: 0 })
  if (r.current.joined !== joined) {
    const sorted = [...ids].sort().join()
    r.current = { joined, sorted, key: r.current.key + (sorted === r.current.sorted ? 1 : 0) }
  }
  return r.current.key
}
