// The moving backdrop: one sheet of characters behind the whole page, never repeating. Pure, so scripts/drift.test.mjs can check it.
// Places are cells, counted from the page's top left; t is seconds. It is worked out from the place alone, so every pane shows its part of the same sheet.
export const ARTS = ['dunes', 'clouds', 'curves'] as const
export type Art = typeof ARTS[number]

const S = Math.sin, C = Math.cos
/** Soft step from 0 to 1 between a and b. */
const ease = (a: number, b: number, x: number) => { const n = Math.min(1, Math.max(0, (x - a) / (b - a))); return n * n * (3 - 2 * n) }
/** Always the same number for the same cell, 0 to 1. */
export const grain = (x: number, y: number) => { const n = S(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n) }

/** From light to heavy; the second set is the upright ticks some clouds are made of. SLOPES: the pieces of a line, turning from lying. */
const LYING = '.:-=+*', UPRIGHT = ".':|;+", SLOPES = '-\\|/'
export const CHARS = [...new Set(LYING + UPRIGHT + SLOPES)].join('')
const [LIES, STANDS, TURNS] = [LYING, UPRIGHT, SLOPES].map(r => [...r].map(c => CHARS.indexOf(c))), RAMPS = [LIES, STANDS]
/** How many strengths a character is drawn in, so it fades instead of blinking. */
export const LEVELS = 12

const FIELDS: Record<Exclude<Art, 'curves'>, { /** How full a place is, 0 to 1. */ full: (x: number, y: number, t: number) => number; /** Lying (0) or upright (1) characters. */ upright: (x: number, y: number, t: number) => number }> = {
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

/** Contour lines of slowly shifting hills, as on a map: thin ones, and every fourth one strong. */
function curve(x: number, y: number, t: number): number {
  t *= 0.35 // hills are slow; any faster and characters blink at the highest speed
  const wa = y / 170 + t * 0.05, wb = x / 190 - t * 0.04, a = x + 40 * S(wa), b = y + 36 * S(wb)
  const p = a / 205 + b / 310 - t * 0.03, q = b / 175 - a / 330 + t * 0.025, r = (a + b) / 118 + t * 0.02, s = (a - 1.3 * b) / 96 - t * 0.03
  const height = LINES * (S(p) + 0.9 * S(q) + 0.45 * S(r) + 0.3 * S(s)), line = Math.round(height)
  // How steep it is here, and which way: that gives the distance to the line, and the way the line runs.
  const cp = C(p), cq = 0.9 * C(q), cr = 0.45 * C(r) / 118, cs = 0.3 * C(s) / 96, da = cp / 205 - cq / 330 + cr + cs, db = cp / 310 + cq / 175 + cr - 1.3 * cs
  const sx = LINES * (da + db * 36 / 190 * C(wb)), sy = LINES * (db + da * 40 / 170 * C(wa))
  const near = 1 - ease(1.5, 6.5, Math.abs(height - line) / (Math.hypot(sx, sy) + 1e-3)), v = near * (line % 4 ? 0.5 : 1)
  if (v < 0.06) return 0
  const turn = Math.round(Math.atan2(sx, -sy) / Math.PI * 4) // in eighths of a circle; half a circle on, a line runs the same way
  return 1 + TURNS[((turn % 4) + 4) % 4] * LEVELS + Math.min(LEVELS - 1, Math.floor(v * LEVELS))
}
/** How many lines a hill of height 1 has. */
const LINES = 3.2

/** What stands in a cell: 0 for nothing, else 1 + character * LEVELS + strength. n is the cell's grain. */
export function cell(art: Art, cx: number, cy: number, t: number, n = grain(cx, cy)): number {
  const x = cx * 6, y = cy * 9
  if (art === 'curves') return curve(x, y, t)
  const { full, upright } = FIELDS[art], v = full(x, y, t)
  if (v < 0.03) return 0
  const ramp = RAMPS[upright(x, y, t) > 0.12 + n * 0.76 ? 1 : 0]
  return 1 + ramp[Math.min(5, Math.max(0, Math.floor(v * 6 + (n - 0.5) * 1.1)))] * LEVELS + Math.min(LEVELS - 1, Math.floor((0.12 + v * 0.95) * LEVELS))
}
