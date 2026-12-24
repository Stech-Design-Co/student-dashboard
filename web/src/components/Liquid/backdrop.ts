import type { LiquidSurfaceId } from '../../data/DataProvider.tsx'

type Rgb = [number, number, number]
/** Each picture: the shadow in the folds, two cloth colours, and the light on the crests. */
export const PAINT: Record<LiquidSurfaceId, [Rgb, Rgb, Rgb, Rgb]> = {
  graphite: [[9, 12, 19], [46, 82, 150], [70, 116, 150], [206, 224, 246]],
  charcoal: [[8, 8, 11], [58, 60, 72], [84, 80, 92], [196, 196, 210]],
  slate: [[4, 13, 20], [12, 84, 116], [22, 116, 110], [150, 224, 220]],
  stone: [[15, 9, 7], [122, 58, 34], [138, 88, 40], [240, 196, 146]],
}

const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }

/** The picture under the glass, drawn here so nobody's artwork is needed: folds of cloth. At the sides, where the glass is, each fold
 *  ends in a crisp edge, because glass only shows where there is an edge to bend. The middle, where text stands on it, stays soft and dark. */
export function paintBackdrop(id: LiquidSurfaceId, w: number, h: number): HTMLCanvasElement {
  const calm = w <= 1100 // one column: text everywhere
  const scale = Math.min(1, 1200 / Math.max(w, h)), W = Math.round(w * scale), H = Math.round(h * scale), c = document.createElement('canvas')
  c.width = W; c.height = H
  const g = c.getContext('2d')!, img = g.createImageData(W, H), px = img.data, [deep, one, two, light] = PAINT[id]
  for (let j = 0, i = 0; j < H; j++) for (let k = 0; k < W; k++, i += 4) {
    const x = k / H, y = j / H
    // Which fold, and how far across it (0 = crest, 1 = just before the next edge).
    const s = 3.1 * (y * 0.95 + x * 0.42 + 0.17 * Math.sin(x * 2.3 + y * 1.4) + 0.09 * Math.sin(x * 5.1 - y * 3.2 + 1) + 0.03 * Math.sin(x * 11 + y * 4)), n = Math.floor(s), f = s - n
    const mid = calm ? 1 : smooth(0.1, 0.2, k / W) * smooth(0.02, 0.17, 1 - k / W), edge = smooth(0, 0.012 + 0.42 * mid, f), hue = 0.5 + 0.5 * Math.sin(x * 1.9 + n * 1.7 + y * 0.8)
    const body = (1 - f) ** 1.6 * edge, crest = Math.exp(-f * 16) * edge * (0.4 + 0.3 * Math.sin(x * 3 + n * 2.4)) * (1 - mid), top = (1 - 0.25 * mid) * (1 - mid * Math.max(0, 0.5 - y * 1.6))
    for (let q = 0; q < 3; q++) { const cloth = one[q] + (two[q] - one[q]) * hue, v = deep[q] + (cloth - deep[q]) * body; px[i + q] = deep[q] + (v + (light[q] - v) * crest - deep[q]) * top }
    px[i + 3] = 255
  }
  g.putImageData(img, 0, 0)
  return c
}
