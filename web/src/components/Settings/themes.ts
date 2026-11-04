import type { AccentId, BackdropId, PaneId, ThemeId } from '../../data/DataProvider.tsx'

export const BACKDROPS: { id: BackdropId; name: string; swatch: string }[] = [
  { id: 'midnight', name: 'Midnight', swatch: 'linear-gradient(135deg, #121a33, #05070e)' },
  { id: 'graphite', name: 'Graphite', swatch: 'linear-gradient(135deg, #1b1f27, #07080b)' },
  { id: 'aurora', name: 'Aurora', swatch: 'linear-gradient(135deg, #221a4d, #0c322f)' },
  { id: 'ember', name: 'Ember', swatch: 'linear-gradient(135deg, #2a1812, #08060a)' },
  { id: 'ocean', name: 'Ocean', swatch: 'linear-gradient(135deg, #0c2a35, #04080c)' },
  { id: 'dusk', name: 'Dusk', swatch: 'linear-gradient(135deg, #241a3a, #07060d)' },
  { id: 'mono', name: 'Mono', swatch: 'linear-gradient(135deg, #141414, #050505)' },
  { id: 'pine', name: 'Pine', swatch: 'linear-gradient(135deg, #0f2416, #050806)' },
  { id: 'wine', name: 'Wine', swatch: 'linear-gradient(135deg, #2c1220, #080507)' },
  { id: 'steel', name: 'Steel', swatch: 'linear-gradient(135deg, #16202c, #06080b)' },
]

/** Whole layout/design systems. Backdrop, pane and intensity are per-theme settings. */
export const THEMES: { id: ThemeId; name: string; chip?: string }[] = [
  { id: 'atrium', name: 'Atrium' },
  { id: 'liquid', name: 'Atrium Liquid', chip: 'liquid-chip' }, // chip class lives in styles/liquid.css
]

export const ACCENTS: { id: AccentId; name: string; hex: string }[] = [
  { id: 'steel', name: 'Steel blue', hex: '#8fb6dc' },
  { id: 'silver', name: 'Silver', hex: '#c9d1dc' },
  { id: 'teal', name: 'Muted teal', hex: '#7fb8b0' },
  { id: 'amber', name: 'Dim amber', hex: '#c8a96e' },
  { id: 'brass', name: 'Brass', hex: '#d2b071' },
  { id: 'ice', name: 'Ice blue', hex: '#ade5f7' },
  { id: 'copper', name: 'Copper', hex: '#c08a5e' },
  { id: 'sage', name: 'Sage', hex: '#9fb79a' },
  { id: 'lavender', name: 'Lavender', hex: '#a9a3d6' },
  { id: 'coral', name: 'Coral', hex: '#e0907a' },
]

export const accentHex = (id: AccentId): string => ACCENTS.find(a => a.id === id)?.hex ?? ACCENTS[0].hex

/**
 * Pane surface: a solid color, its default opacity and the highest opacity it allows (real %).
 * The caps keep secondary text readable over the dark backdrops; white and tinted surfaces wash out early.
 * Clear is the wireframe's glass; Frost is the darker near-opaque surface.
 */
export const PANES: { id: PaneId; name: string; color: string; opacity: number; cap: number }[] = [
  { id: 'clear', name: 'Clear', color: 'rgb(255, 255, 255)', opacity: 6, cap: 24 },
  { id: 'frost', name: 'Frost', color: 'rgb(12, 14, 22)', opacity: 58, cap: 90 },
  { id: 'smoke', name: 'Smoke', color: 'rgb(255, 255, 255)', opacity: 11, cap: 24 },
  { id: 'slate', name: 'Slate', color: 'rgb(36, 46, 72)', opacity: 36, cap: 90 },
  { id: 'tint', name: 'Tint', color: 'color-mix(in srgb, var(--accent) 77.3%, white)', opacity: 16, cap: 28 },
]
const paneOf = (id: PaneId) => PANES.find(p => p.id === id) ?? PANES[0]
export const PANE_LEVEL_DEFAULT = 50
/** The slider's 0-100 level as real opacity: 0 is none, 50 the surface's default, 100 its cap. */
export const paneOpacity = (id: PaneId, level = PANE_LEVEL_DEFAULT): number => {
  const { opacity, cap } = paneOf(id)
  return level <= 50 ? opacity * level / 50 : opacity + (cap - opacity) * (level - 50) / 50
}
export const paneCss = (id: PaneId, level?: number): string =>
  `color-mix(in srgb, ${paneOf(id).color} ${paneOpacity(id, level)}%, transparent)`
