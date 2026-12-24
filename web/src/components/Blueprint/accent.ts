/** Accents you pick yourself. The four that come with Blueprint are tuned by hand in blueprint.css. */
export type Hex = `#${string}`
type Rgb = [number, number, number]
const RECENT_MAX = 5
export const isHex = (v: unknown): v is Hex => typeof v === 'string' && /^#[0-9a-f]{6}$/.test(v)
export const validRecent = (v: unknown): Hex[] => (Array.isArray(v) ? [...new Set(v.filter(isHex))].slice(0, RECENT_MAX) : [])
export const remember = (hex: Hex, recent: Hex[]): Hex[] => validRecent([hex, ...recent])

const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)) as Rgb
const hex = (c: Rgb) => `#${c.map(x => Math.round(x).toString(16).padStart(2, '0')).join('')}` as Hex
const mix = (a: string, b: string, t: number): Hex => { const [x, y] = [rgb(a), rgb(b)]; return hex(x.map((v, i) => v + (y[i] - v) * t) as Rgb) }
const lum = (h: string) => rgb(h).map(x => x / 255).map(x => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((a, x, i) => a + x * [0.2126, 0.7152, 0.0722][i], 0)
export const contrast = (a: string, b: string): number => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
/** A red that leans to crimson. One that leans to orange is far enough from late already. Late tags then turn orange-red, as with deep crimson, so they aren't taken for the accent. */
function reddish(h: string): boolean {
  const [r, g, b] = rgb(h), max = Math.max(r, g, b), d = max - Math.min(r, g, b)
  if (r !== max || d < max * 0.35) return false
  const hue = (g - b) / d * 60
  return hue <= 0 && hue >= -25
}

/** The colour as picked, moved toward white (dark mode) or black only as far as it must to be seen and read:
 *  the fill 3:1 on the ground and on pop-ups; the text 4.5:1 on the ground, on pop-ups and on the accent's own tint. Ink is whichever of white and black reads better. */
export function accentValues(picked: Hex, mode: 'dark' | 'light') {
  const dark = mode === 'dark', end = dark ? '#ffffff' : '#000000', ground = dark ? '#0a0a0a' : '#f9f9f9', raised = dark ? '#2b2b2b' : '#f9f9f9'
  const until = (from: Hex, ok: (c: Hex) => boolean) => { for (let t = 0; t < 1; t += 0.02) { const c = mix(from, end, t); if (ok(c)) return c } return end as Hex }
  const fill = until(picked, c => contrast(c, ground) >= 3 && contrast(c, raised) >= 3), tint = mix(ground, fill, 0.1)
  const text = until(fill, c => contrast(c, raised) >= 4.5 && contrast(c, tint) >= 4.5)
  const white = contrast('#ffffff', fill) > contrast('#000000', fill)
  return { fill, text, ink: white ? '#ffffff' : '#000000', /** Shades of the fill go this way, so ink on it never gets harder to read. */ away: white ? '#000000' : '#ffffff', reddish: reddish(fill) }
}

/** Hue 0 to 360, saturation and brightness 0 to 1: what the picker's square and slider are made of. */
export type Hsv = [h: number, s: number, v: number]
export function toHsv(h: string): Hsv {
  const [r, g, b] = rgb(h).map(x => x / 255), v = Math.max(r, g, b), d = v - Math.min(r, g, b)
  const hue = !d ? 0 : v === r ? ((g - b) / d + 6) % 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [hue * 60, v && d / v, v]
}
export const fromHsv = ([h, s, v]: Hsv): Hex => hex([5, 3, 1].map(n => { const k = (n + h / 60) % 6; return 255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) }) as Rgb)
/** What was typed or pasted, as a colour: with or without #, three digits or six. */
export function readHex(text: string): Hex | null {
  const t = text.trim().toLowerCase().replace(/^#/, ''), h = `#${t.length === 3 ? [...t].map(c => c + c).join('') : t}`
  return isHex(h) ? h : null
}
