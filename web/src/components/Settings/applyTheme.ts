import type { UiPrefs } from '../../data/DataProvider.tsx'
import { applyBlueprint } from '../Blueprint/BlueprintBoot.tsx'
import { accentHex, liquidAccentOf, paneCss, paneOpacity, surfaceOf } from './themes.ts'

const EDGES = { compact: '1.2rem', comfortable: '3rem', roomy: '5rem' }

/** Puts the chosen theme on <html>, so the body background and every panel pick it up. */
export function applyTheme(ui: UiPrefs) {
  const root = document.documentElement
  const t = ui.themes.atrium, lq = ui.themes.liquid
  if (ui.theme === 'blueprint') { applyBlueprint(ui.themes.blueprint); return }
  root.dataset.theme = ui.theme
  delete root.dataset.mode; delete root.dataset.accent
  if (ui.theme === 'liquid') {
    const surface = surfaceOf(lq.surface), accent = liquidAccentOf(lq.accent)
    delete root.dataset.backdrop
    for (const p of ['--pane', '--pane-overlay', '--gi']) root.style.removeProperty(p)
    root.style.setProperty('--accent', accent.hex)
    root.style.setProperty('--accent-ink', accent.ink)
    // Where white text stands on it, the accent is darkened until that text reads.
    root.style.setProperty('--accent-fill', accent.ink === '#ffffff' ? `color-mix(in srgb, ${accent.hex} 78%, black)` : accent.hex)
    root.style.setProperty('--lq-base', surface.base)
    root.style.setProperty('--lq-tray', surface.tray)
    root.style.setProperty('--g', String(lq.glass / 100))
    root.style.setProperty('--edge', EDGES[lq.edges] ?? EDGES.comfortable)
    return
  }
  const paneLevel = t.paneLevel[t.pane]
  for (const p of ['--accent-ink', '--accent-fill', '--lq-base', '--lq-tray', '--g', '--edge']) root.style.removeProperty(p)
  root.dataset.backdrop = t.backdrop
  root.style.setProperty('--accent', accentHex(ui.accent))
  root.style.setProperty('--pane', paneCss(t.pane, paneLevel))
  // Overlays sit over the panes' blur, so they darken as opacity rises above the default and stay readable.
  const veil = Math.max(0, paneOpacity(t.pane, paneLevel) - paneOpacity(t.pane)) / (100 - paneOpacity(t.pane)) * 85
  root.style.setProperty('--pane-overlay', `color-mix(in srgb, rgb(6, 8, 14) ${veil}%, ${paneCss(t.pane)})`)
  root.style.setProperty('--gi', String(t.intensity / 100))
}
