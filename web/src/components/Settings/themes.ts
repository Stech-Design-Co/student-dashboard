import type { AccentId, BackdropId, BlueprintAccentId, LiquidAccentId, LiquidSurfaceId, PaneId, ThemeId } from '../../data/DataProvider.tsx'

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

/** Whole layout/design systems. Each brings its own Appearance options. */
export const THEMES: { id: ThemeId; name: string; chip?: string }[] = [
  { id: 'atrium', name: 'Atrium' },
  { id: 'liquid', name: 'Liquid', chip: 'liquid-chip' }, // chip class lives in styles/liquid.css
  { id: 'blueprint', name: 'Blueprint', chip: 'blueprint-chip' }, // styles/blueprint.css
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

/** Only for the dots in Settings: the values, one set per mode, are in styles/blueprint.css. */
export const BLUEPRINT_ACCENTS: { id: BlueprintAccentId; name: string; swatch: string }[] = [
  { id: 'orange', name: 'Orange', swatch: 'color(display-p3 0.98 0.365 0.098)' },
  { id: 'blue', name: 'Blue', swatch: 'color(display-p3 0.2 0.5 0.98)' },
  { id: 'crimson', name: 'Deep crimson', swatch: 'color(display-p3 0.78 0.07 0.24)' },
  { id: 'gray', name: 'Black or gray', swatch: 'linear-gradient(135deg, #c8c8c8 50%, #262626 50%)' },
]

/** Liquid's surfaces. The picture behind the glass is painted in backdrop.ts; these are its solid colours: base is the ground, tray is pop-ups and what floats when there is no glass. */
export const SURFACES: { id: LiquidSurfaceId; name: string; base: string; tray: string }[] = [
  { id: 'graphite', name: 'Graphite', base: '#11151d', tray: '#1a212d' },
  { id: 'charcoal', name: 'Charcoal', base: '#111113', tray: '#1e1e22' },
  { id: 'slate', name: 'Slate', base: '#0a151b', tray: '#13242d' },
  { id: 'stone', name: 'Stone', base: '#17110d', tray: '#2a1f18' },
]
export const surfaceOf = (id: LiquidSurfaceId) => SURFACES.find(x => x.id === id) ?? SURFACES[0]

/** Blue and green are the dark-mode values Glisse measured from iOS 26; the rest are Apple's dark-mode system colors. */
export const LIQUID_ACCENTS: { id: LiquidAccentId; name: string; hex: string; ink: string }[] = [
  { id: 'blue', name: 'Blue', hex: '#0091ff', ink: '#ffffff' },
  { id: 'green', name: 'Green', hex: '#30d158', ink: '#06210e' },
  { id: 'indigo', name: 'Indigo', hex: '#5e5ce6', ink: '#ffffff' },
  { id: 'teal', name: 'Teal', hex: '#40c8e0', ink: '#06222a' },
  { id: 'orange', name: 'Orange', hex: '#ff9f0a', ink: '#2b1a00' },
  { id: 'pink', name: 'Pink', hex: '#ff375f', ink: '#ffffff' },
  { id: 'purple', name: 'Purple', hex: '#bf5af2', ink: '#ffffff' },
  { id: 'red', name: 'Red', hex: '#ff453a', ink: '#ffffff' },
  { id: 'yellow', name: 'Yellow', hex: '#ffd60a', ink: '#2b2500' },
  { id: 'silver', name: 'Silver', hex: '#c7c7cc', ink: '#17171a' },
]
export const liquidAccentOf = (id: LiquidAccentId) => LIQUID_ACCENTS.find(x => x.id === id) ?? LIQUID_ACCENTS[0]
