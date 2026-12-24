// Liquid's own icons, drawn for this app on a 24 grid: one round-ended line, soft corners, nothing copied from Apple's set.
// Each has two looks: a line, and a solid shape (weight="fill") for the page you are on.
import type { ComponentProps, ReactNode } from 'react'
import type { Icon } from '@phosphor-icons/react'

const draw = (line: ReactNode, solid: ReactNode) => (function LiquidIcon({ size, weight, ...p }: ComponentProps<Icon>) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={weight === 'bold' ? 2 : 1.6} strokeLinecap="round" strokeLinejoin="round" {...p}>
      {weight === 'fill' ? solid : line}
    </svg>
  )
}) as unknown as Icon
/** A filled shape without an outline; inner shapes are holes. */
const S = ({ d }: { d: string }) => <path d={d} fill="currentColor" fillRule="evenodd" stroke="none" />

/** Eight soft teeth: a circle whose radius swings eight times on the way round. */
const COG = Array.from({ length: 128 }, (_, i) => {
  const a = i / 128 * 2 * Math.PI, r = 8.1 + 1.15 * Math.tanh(1.9 * Math.cos(8 * a))
  return `${i ? 'L' : 'M'}${(12 + r * Math.sin(a)).toFixed(2)} ${(12 - r * Math.cos(a)).toFixed(2)}`
}).join('') + 'Z'
const HOUSE = 'M3.6 11.7c0-.9.4-1.7 1-2.2l5.7-5a2.6 2.6 0 0 1 3.4 0l5.7 5c.6.5 1 1.3 1 2.2v5.7a3 3 0 0 1-3 3H6.6a3 3 0 0 1-3-3Z'

export const LqHome = draw(<><path d={HOUSE} /><path d="M9.6 20.2v-4a2.4 2.4 0 0 1 4.8 0v4" /></>, <S d={`${HOUSE}M9.9 20.4h4.2v-4a2.1 2.1 0 0 0-4.2 0Z`} />)
export const LqTasks = draw(
  <><circle cx="6.3" cy="7" r="3.3" /><path d="m5 7.1 1 1 1.7-2" strokeWidth="1.4" /><circle cx="6.3" cy="17" r="3.3" /><path d="M13.4 7h7.4M13.4 17h7.4" /></>,
  <><S d="M6.3 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8ZM5 6.3a.75.75 0 0 0-1.1 1.1l1.5 1.5c.3.3.8.3 1.1 0l2.3-2.7a.75.75 0 0 0-1.1-1L5.9 7.2Z" /><circle cx="6.3" cy="17" r="4" fill="currentColor" stroke="none" /><path d="M13.6 7h7M13.6 17h7" strokeWidth="2.4" /></>)
export const LqMail = draw(<><rect x="2.8" y="4.8" width="18.4" height="14.4" rx="4" /><path d="m4 7.4 6.3 5.1a2.7 2.7 0 0 0 3.4 0L20 7.4" /></>,
  <S d="M3.1 6.3A4 4 0 0 1 6.5 4.4h11a4 4 0 0 1 3.4 1.9l-7.5 6.1a2.2 2.2 0 0 1-2.8 0ZM2.4 8.1l7.1 5.8a4 4 0 0 0 5 0l7.1-5.8v7.5a4 4 0 0 1-4 4H6.4a4 4 0 0 1-4-4Z" />)
const RAYS = 'M12 3.2v1.9M4.9 6.2l1.3 1.3M19.1 6.2l-1.3 1.3'
export const LqDay = draw(<><path d={`${RAYS}M7.2 15.4v-1a4.8 4.8 0 0 1 9.6 0v1M2.8 15.4h18.4M7 19.8h10`} /></>,
  <><path d={`${RAYS}M2.8 16h18.4M7 20h10`} strokeWidth="2" /><S d="M6.6 14.1a5.4 5.4 0 0 1 10.8 0Z" /></>)
export const LqGear = draw(<><path d={COG} /><circle cx="12" cy="12" r="3.1" /></>, <S d={`${COG}M12 8.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4Z`} />)
export const LqSidebar = draw(<><rect x="2.8" y="4.5" width="18.4" height="15" rx="4.2" /><path d="M9.3 4.5v15M5.5 8.4h1.2M5.5 11.4h1.2" /></>, <><rect x="2.8" y="4.5" width="18.4" height="15" rx="4.2" /><S d="M7 4.5h2.3v15H7a4.2 4.2 0 0 1-4.2-4.2V8.7A4.2 4.2 0 0 1 7 4.5Z" /></>)
