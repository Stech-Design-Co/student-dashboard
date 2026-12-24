// The moving textures: short loops of characters that come back to where they began, and repeat without a seam. Pure, so scripts/drift.test.mjs can check them.
export type Art = 'waves' | 'contour' | 'rain' | 'rings' | 'dunes'
interface Loop { cols: number; rows: number; frames: number; /** Time per step. */ ms: number; at: (x: number, y: number, t: number) => string }

const TAU = 2 * Math.PI
/** Always the same number for the same cell, 0 to 1. */
const grain = (x: number, y: number) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n) }
const pick = (s: string, n: number) => s[Math.min(s.length - 1, Math.max(0, Math.floor(n * s.length)))]
/** Waves with whole numbers of turns across the tile and the loop. */
const field = (waves: number[][], cols: number, rows: number, frames: number) => (x: number, y: number, t: number) =>
  waves.reduce((n, [a, b, c, p], i) => n + Math.sin(TAU * (a * x / cols + b * y / rows + c * t / frames) + p) / (1 + i * 0.35), 0)

const soft = field([[1, 1, 1, 0.3], [2, -1, -1, 1.9], [-1, 2, 1, 4.1], [3, 1, -2, 2.6], [1, -3, 2, 5.2]], 72, 48, 20)
const land = field([[1, 0, 1, 0.4], [0, 1, -1, 2.2], [1, 1, 0, 3.7], [2, -1, 1, 1.1]], 72, 48, 32)
const EDGE = '",^:;_-+', BODY = '.\'.|..\'.'

export const ARTS: Record<Art, Loop> = {
  /** Soft shapes that drift: mostly points and short ticks, busier marks along the edges. */
  waves: { cols: 72, rows: 48, frames: 20, ms: 100, at: (x, y, t) => {
    const h = soft(x, y, t), g = grain(x, y)
    return h < 0.15 ? ' ' : h < 0.5 ? EDGE[Math.floor((g + h * 4) * 4) % EDGE.length] : BODY[Math.floor((g * 3 + h) * 3) % BODY.length]
  } },
  /** A map's height lines, each drawn with the stroke that runs its way. */
  contour: { cols: 72, rows: 48, frames: 32, ms: 140, at: (x, y, t) => {
    const h = land(x, y, t), dx = land(x + 1, y, t) - h, dy = land(x, y + 1, t) - h, slope = Math.hypot(dx, dy * 0.6), k = h * 2.4, off = Math.abs(k - Math.round(k)) / 2.4
    if (off > slope * 0.55) return grain(x, y) > 0.985 ? '+' : ' '
    const a = Math.abs(dx) / (Math.abs(dy) * 0.6 + 1e-6)
    return a < 0.45 ? '-' : a > 2.2 ? '|' : dx * dy > 0 ? '/' : '\\'
  } },
  /** Columns that fall, each with a tail that thins out. */
  rain: { cols: 180, rows: 32, frames: 32, ms: 90, at: (x, y, t) => {
    if (grain(x, 7) < 0.45) return ' '
    const tail = 6 + Math.floor(grain(x, 3) * 14), d = ((Math.floor(grain(x, 1) * 32) + t - y) % 32 + 32) % 32
    return d > tail ? ' ' : d === 0 ? '|' : pick(":;'.", d / tail)
  } },
  /** Rings that spread from a few points and fade. */
  rings: { cols: 150, rows: 88, frames: 24, ms: 100, at: (x, y, t) => {
    let best = 0
    for (const [cx, cy, p, size] of [[18, 14, 0, 15], [52, 34, 0.4, 21], [88, 12, 0.7, 11], [124, 26, 0.2, 18], [22, 60, 0.55, 19], [70, 72, 0.1, 13], [106, 58, 0.85, 22], [142, 78, 0.35, 12]]) {
      const dx = Math.abs(x - cx), dy = Math.abs(y - cy), d = Math.hypot(Math.min(dx, 150 - dx), Math.min(dy, 88 - dy) * 1.6)
      if (d < size) best = Math.max(best, (0.5 + 0.5 * Math.cos(TAU * (d / 5 - t / 24 - p))) * (1 - d / size))
    }
    return best < 0.16 ? ' ' : pick(".':-+*", (best - 0.16) * 1.4)
  } },
  /** Bands that get denser and thinner, like shading. */
  dunes: { cols: 160, rows: 80, frames: 24, ms: 110, at: (x, y, t) => {
    const v = 0.5 + 0.5 * Math.sin(TAU * (2 * x / 160 + 2 * y / 80 - t / 24) + 1.5 * Math.sin(TAU * (3 * y / 80 - 3 * x / 160)) + 0.8 * Math.sin(TAU * (x / 160 + y / 80 + 0.2)) + 0.5 * Math.sin(TAU * (7 * x / 160 + t / 24)))
    return v < 0.52 ? ' ' : pick('..::--==+*', (v - 0.52) / 0.5 + (grain(x, y) - 0.5) * 0.22)
  } },
}

/** One frame, row by row; a space is an empty cell. */
export function frame(t: number, art: Art = 'waves'): string[] {
  const { cols, rows, frames, at } = ARTS[art]
  return Array.from({ length: rows }, (_, y) => Array.from({ length: cols }, (_, x) => at(x, y, t % frames)).join(''))
}
