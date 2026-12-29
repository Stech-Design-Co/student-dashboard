import { useReducedMotion } from 'motion/react'
import { useEffect, useRef } from 'react'

const RAMP = ' ..::--==++**', COLS = 60, ROWS = 6 /* the card's; the Emails page has room for more */
/** Two waves that run through each other, in the characters of the backdrop. */
const frame = (t: number, cols: number, rows: number): string => Array.from({ length: rows }, (_, y) => Array.from({ length: cols }, (_, x) => {
  const v = Math.sin(x * 0.2 - t * 3 + 0.9 * Math.sin(y * 0.8 + t * 1.1)) + 0.6 * Math.sin(x * 0.07 + y * 0.7 - t * 1.7)
  return RAMP[Math.max(0, Math.min(RAMP.length - 1, Math.round((v / 3.2 + 0.4) * RAMP.length)))]
}).join('')).join('\n')

/** Where the draft will stand, while your agent writes it. Someone who wants less motion sees it stand still. */
export function Writing({ cols = COLS, rows = ROWS }: { cols?: number; rows?: number }) {
  const pre = useRef<HTMLPreElement>(null), still = useReducedMotion()
  useEffect(() => {
    if (still) return
    let id = 0, last = 0
    const draw = (now: number) => { if (now - last > 45) { last = now; if (pre.current) pre.current.textContent = frame(now / 1000, cols, rows) } id = requestAnimationFrame(draw) }
    id = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(id)
  }, [still, cols, rows])
  return <div className="mc-writing" aria-hidden="true"><pre ref={pre}>{frame(0, cols, rows)}</pre></div>
}
