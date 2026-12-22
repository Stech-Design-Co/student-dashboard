// One motion language for the whole dashboard. Tune here, not in components.
import { useEffect, useRef } from 'react'
import { useReducedMotion } from 'motion/react'
import type { TargetAndTransition, Transition } from 'motion/react'
import { useUi } from './data/DataProvider.tsx'
import type { ThemeId } from './data/DataProvider.tsx'

/** Glass sliding into place: selector pills, panels morphing. */
export const glide: Transition = { type: 'spring', stiffness: 420, damping: 38, mass: 0.9 }
/** Something growing or expanding: settings pane, done section. */
export const expand: Transition = { type: 'spring', stiffness: 320, damping: 32, mass: 1 }
/** Content swapping inside a fixed frame: usage styles, calendar views. */
export const swap = { enter: { duration: 0.32, ease: [0.2, 0.8, 0.2, 1] as const }, exit: { duration: 0.14, ease: 'easeIn' as const } }
/** A value filling toward its reading: bars, rings, gauge ticks. */
export const fill: Transition = { duration: 0.8, ease: [0.2, 0.8, 0.2, 1] }
/** Rows entering or leaving a list. */
export const row = { initial: { opacity: 0, y: 4 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -4 }, transition: { duration: 0.22, ease: [0.2, 0.8, 0.2, 1] as const, layout: expand } }

/** A theme's motion. The five base values plus optional extras a theme can switch on. */
export interface MotionProfile {
  glide: Transition
  expand: Transition
  swap: typeof swap
  fill: Transition
  row: { initial: TargetAndTransition; animate: TargetAndTransition; exit: TargetAndTransition; transition: Transition }
  /** Sliding pills stretch along their travel axis by this factor mid-glide (unset = no stretch). */
  stretch?: { peak: number; transition: Transition }
  /** Spread onto glass buttons (motion.button): press compress. Empty = no press motion. */
  press: { whileTap?: TargetAndTransition; transition?: Transition }
}

/** Atrium: the values above, unchanged. */
const ATRIUM: MotionProfile = { glide, expand, swap, fill, row, press: {} }

/** Liquid: a hint of settle on springs, a softer row rise, pill stretch and press compress. */
const liquidExpand: Transition = { type: 'spring', stiffness: 300, damping: 28, mass: 1 }
const LIQUID: MotionProfile = {
  glide: { type: 'spring', stiffness: 380, damping: 30, mass: 0.9 },
  expand: liquidExpand,
  swap,
  fill,
  row: { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -4 }, transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1], layout: liquidExpand } },
  stretch: { peak: 1.06, transition: { duration: 0.42, times: [0, 0.35, 1], ease: [0.22, 1, 0.36, 1] } },
  press: { whileTap: { scale: 0.97 }, transition: { type: 'spring', stiffness: 500, damping: 30 } },
}

/** Blueprint: quick and flat, no settle; only a small press. */
const crisp: Transition = { type: 'spring', stiffness: 620, damping: 50, mass: 1 }
const BLUEPRINT: MotionProfile = { glide: crisp, expand: crisp, swap: { enter: { ...swap.enter, duration: 0.2 }, exit: { ...swap.exit, duration: 0.1 } }, fill: { ...fill, duration: 0.5 }, row: { ...row, transition: { ...row.transition, duration: 0.18, layout: crisp } }, press: { whileTap: { scale: 0.97 }, transition: { duration: 0.1 } } }

const PROFILES: Record<ThemeId, MotionProfile> = { atrium: ATRIUM, liquid: LIQUID, blueprint: BLUEPRINT }

/**
 * The active theme's motion profile. Under reduced motion the extras (stretch, press) are
 * dropped: MotionConfig reducedMotion="user" only makes them instant, so a press would still jump.
 */
export function useMotion(): MotionProfile {
  const p = PROFILES[useUi().ui.theme] ?? ATRIUM
  const reduce = useReducedMotion()
  return reduce && (p.stretch || p.press.whileTap) ? { ...p, stretch: undefined, press: {} } : p
}

/**
 * Props for a sliding layoutId pill, called in the component that owns the pills. A pill
 * remounts on every selection change, so its stretch keyframes run once, on mount. The pill
 * present at first render gets initial={false}: no stretch on page load or pane open, and
 * later re-renders pass the same keyframes, so nothing replays.
 */
export function usePillMotion(base: 'glide' | 'expand', axis: 'x' | 'y'): { transition: Transition; animate?: TargetAndTransition; initial?: false } {
  const m = useMotion()
  const mounted = useRef(false)
  useEffect(() => { mounted.current = true }, [])
  if (!m.stretch) return { transition: m[base] }
  const key = axis === 'x' ? 'scaleX' : 'scaleY'
  return { transition: { ...m[base], [key]: m.stretch.transition }, animate: { [key]: [1, m.stretch.peak, 1] }, ...(mounted.current ? {} : { initial: false as const }) }
}
