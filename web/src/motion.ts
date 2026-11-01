// One motion language for the whole dashboard. Tune here, not in components.
import type { Transition } from 'motion/react'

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
