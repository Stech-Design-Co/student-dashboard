import type { AccentId, ThemeId } from '../../data/DataProvider.tsx'

export const THEMES: { id: ThemeId; name: string; swatch: string }[] = [
  { id: 'midnight', name: 'Midnight', swatch: 'linear-gradient(135deg, #121a33, #05070e)' },
  { id: 'graphite', name: 'Graphite', swatch: 'linear-gradient(135deg, #1b1f27, #07080b)' },
  { id: 'aurora', name: 'Aurora', swatch: 'linear-gradient(135deg, #221a4d, #0c322f)' },
]

export const ACCENTS: { id: AccentId; name: string; hex: string }[] = [
  { id: 'steel', name: 'Steel blue', hex: '#8fb6dc' },
  { id: 'silver', name: 'Silver', hex: '#c9d1dc' },
  { id: 'teal', name: 'Muted teal', hex: '#7fb8b0' },
  { id: 'amber', name: 'Dim amber', hex: '#c8a96e' },
  { id: 'brass', name: 'Brass', hex: '#d2b071' },
  { id: 'ice', name: 'Ice blue', hex: '#ade5f7' },
]

export const accentHex = (id: AccentId): string => ACCENTS.find(a => a.id === id)?.hex ?? ACCENTS[0].hex
