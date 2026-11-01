import type { AccentId, PaneId, ThemeId } from '../../data/DataProvider.tsx'

export const THEMES: { id: ThemeId; name: string; swatch: string }[] = [
  { id: 'midnight', name: 'Midnight', swatch: 'linear-gradient(135deg, #121a33, #05070e)' },
  { id: 'graphite', name: 'Graphite', swatch: 'linear-gradient(135deg, #1b1f27, #07080b)' },
  { id: 'aurora', name: 'Aurora', swatch: 'linear-gradient(135deg, #221a4d, #0c322f)' },
  { id: 'ember', name: 'Ember', swatch: 'linear-gradient(135deg, #2a1812, #08060a)' },
  { id: 'ocean', name: 'Ocean', swatch: 'linear-gradient(135deg, #0c2a35, #04080c)' },
  { id: 'dusk', name: 'Dusk', swatch: 'linear-gradient(135deg, #241a3a, #07060d)' },
  { id: 'mono', name: 'Mono', swatch: 'linear-gradient(135deg, #141414, #050505)' },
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

/** Pane surface. Clear is the wireframe's glass; Frost is the darker near-opaque surface. */
export const PANES: { id: PaneId; name: string; css: string }[] = [
  { id: 'clear', name: 'Clear', css: 'rgba(255, 255, 255, 0.06)' },
  { id: 'frost', name: 'Frost', css: 'rgba(12, 14, 22, 0.58)' },
  { id: 'smoke', name: 'Smoke', css: 'rgba(255, 255, 255, 0.11)' },
  { id: 'slate', name: 'Slate', css: 'rgba(36, 46, 72, 0.36)' },
]
export const paneCss = (id: PaneId): string => PANES.find(p => p.id === id)?.css ?? PANES[0].css
