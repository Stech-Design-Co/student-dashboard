// The moving backdrop: one sheet of characters behind the whole page, never repeating. Pure, so scripts/drift.test.mjs can check it.
// Places are cells, counted from the page's top left; t is seconds. It is worked out from the place alone, so every pane shows its part of the same sheet.
export type Art = 'dunes' | 'clouds'

const S = Math.sin
/** Soft step from 0 to 1 between a and b. */
const ease = (a: number, b: number, x: number) => { const n = Math.min(1, Math.max(0, (x - a) / (b - a))); return n * n * (3 - 2 * n) }
/** Always the same number for the same cell, 0 to 1. */
export const grain = (x: number, y: number) => { const n = S(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n) }

/** From light to heavy; the second set is the upright ticks some clouds are made of. */
const LYING = '.:-=+*', UPRIGHT = ".':|;+"
export const CHARS = [...new Set(LYING + UPRIGHT)].join('')
const RAMPS = [LYING, UPRIGHT].map(r => [...r].map(c => CHARS.indexOf(c)))
/** How many strengths a character is drawn in, so it fades instead of blinking. */
export const LEVELS = 12

const FIELDS: Record<Art, { /** How full a place is, 0 to 1. */ full: (x: number, y: number, t: number) => number; /** Lying (0) or upright (1) characters. */ upright: (x: number, y: number, t: number) => number }> = {
  /** Bands that thicken and thin. */
  dunes: {
    full: (x, y, t) => {
      const a = x + 34 * S(y / 120 + t * 0.10), b = y + 30 * S(x / 160 - t * 0.08)
      return ease(0.02, 1.3, S((a * 0.62 + b * 1.05) / 78 - t * 0.16 + 1.35 * S(b / 105 - a / 150 + t * 0.05) + 0.7 * S((a + b) / 260 - t * 0.04)) + 0.32 * S(a / 47 + t * 0.12))
    },
    upright: () => 0,
  },
  /** Rounder, looser shapes with more empty room. */
  clouds: {
    full: (x, y, t) => {
      const a = x + 46 * S(y / 131 + t * 0.11) + 30 * S((x + y) / 210 - t * 0.07), b = y + 38 * S(x / 173 - t * 0.09) + 26 * S((x - y) / 240 + t * 0.06)
      return ease(0.25, 2.1, S(a / 92 + b / 150 - t * 0.10) + 0.8 * S(b / 71 - a / 190 + t * 0.08) + 0.55 * S((a + b) / 57 - t * 0.13) + 0.35 * S((a - 1.4 * b) / 43 + t * 0.09))
    },
    upright: (x, y, t) => ease(-0.3, 0.3, S(x / 190 - t * 0.04) + S(y / 160 + t * 0.05 + x / 310)),
  },
}

/** What stands in a cell: 0 for nothing, else 1 + character * LEVELS + strength. n is the cell's grain. */
export function cell(art: Art, cx: number, cy: number, t: number, n = grain(cx, cy)): number {
  const { full, upright } = FIELDS[art], x = cx * 6, y = cy * 9, v = full(x, y, t)
  if (v < 0.03) return 0
  const ramp = RAMPS[upright(x, y, t) > 0.12 + n * 0.76 ? 1 : 0]
  return 1 + ramp[Math.min(5, Math.max(0, Math.floor(v * 6 + (n - 0.5) * 1.1)))] * LEVELS + Math.min(LEVELS - 1, Math.floor((0.12 + v * 0.95) * LEVELS))
}
