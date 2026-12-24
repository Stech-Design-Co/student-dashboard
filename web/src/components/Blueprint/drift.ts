// The moving texture's one loop: soft shapes of characters that drift and come back to where they began. Pure, so scripts/drift.test.mjs can check it.
export const COLS = 72, ROWS = 48, FRAMES = 20
/** From the middle of a shape to its edge. Mostly points and short ticks; the busier marks only stand along the edges. */
const BODY = '.\'.|..\'.', EDGE = '",^:;_-+'

/** Waves with whole numbers of turns across the tile and the loop, so it repeats without a seam in both. */
const WAVES = [[1, 1, 1, 0.3], [2, -1, -1, 1.9], [-1, 2, 1, 4.1], [3, 1, -2, 2.6], [1, -3, 2, 5.2]]
const height = (x: number, y: number, t: number) => WAVES.reduce((n, [a, b, c, p], i) => n + Math.sin(2 * Math.PI * (a * x / COLS + b * y / ROWS + c * t / FRAMES) + p) / (1 + i * 0.35), 0)
/** Always the same number for the same cell, 0 to 1. */
const grain = (x: number, y: number) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n) }

/** One frame, row by row; a space is an empty cell. */
export function frame(t: number): string[] {
  return Array.from({ length: ROWS }, (_, y) => Array.from({ length: COLS }, (_, x) => {
    const h = height(x, y, t), g = grain(x, y)
    if (h < 0.15) return ' '
    return h < 0.5 ? EDGE[Math.floor((g + h * 4) * 4) % EDGE.length] : BODY[Math.floor((g * 3 + h) * 3) % BODY.length]
  }).join(''))
}
