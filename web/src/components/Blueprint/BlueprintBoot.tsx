import { useLayoutEffect } from 'react'
import type { BlueprintSettings } from '../../data/DataProvider.tsx'
import { accentValues, isHex } from './accent.ts'
import { navStyle } from './BlueprintNavEdge.tsx'
import { Panes } from '../Panes/Panes.tsx'
import { DEFAULT_LAYOUT } from '../Panes/layout.ts'

/** Everything Blueprint needs is in blueprint.css, so the other themes' inline values are cleared. */
export function applyBlueprint({ mode, accent, texture, glass }: BlueprintSettings) {
  const root = document.documentElement
  root.dataset.theme = 'blueprint'
  root.dataset.mode = mode
  root.dataset.accent = isHex(accent) ? 'custom' : accent
  delete root.dataset.backdrop
  root.style.setProperty('--texture', String(texture / 100))
  root.style.setProperty('--glass-level', String((glass - 50) / (glass < 50 ? 250 : 50))) // 0 in the middle, 1 at 100%; a shorter way down, so words stay readable at 0%
  for (const p of ['--accent', '--accent-ink', '--accent-text', '--away', '--accent-fill', '--pane', '--pane-overlay', '--gi', '--lq-base', '--lq-tray', '--g']) root.style.removeProperty(p)
  const own = isHex(accent) ? accentValues(accent, mode) : null
  if (own) for (const [p, v] of [['--accent', own.fill], ['--accent-ink', own.ink], ['--accent-text', own.text], ['--away', own.away]]) root.style.setProperty(p, v)
  root.toggleAttribute('data-reddish', !!own?.reddish)
}

/** The empty frame while data loads, or what to do when it can't. */
export function BlueprintBoot({ bp, failed, onRetry }: { bp: BlueprintSettings; failed: boolean; onRetry: () => void }) {
  useLayoutEffect(() => applyBlueprint(bp), [bp.mode, bp.accent, bp.texture, bp.glass]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <main className={bp.navOpen ? 'bp' : 'bp shut'} style={navStyle(bp)}>
      <BlueprintFrame />
      <div className="bp-side" />
      {failed ? (
        <div className="bp-msg" role="alert">
          <h1 className="h">Couldn’t load your data</h1>
          <p>Your saved changes are still on this device.</p>
          <button type="button" className="gb accent" onClick={onRetry}>Try again</button>
        </div>
      ) : (
        <div className="bp-loading" role="status" aria-label="Loading">
          <Panes className="bp-grid" layout={bp.layout ?? DEFAULT_LAYOUT} cell={() => <><i /><i /><i /></>} />
        </div>
      )}
    </main>
  )
}

/** The stars where the frame's lines meet. The lines themselves are the frame's background. */
export const BlueprintFrame = () => <>{['tl', 'tm', 'tr', 'bl', 'bm', 'br'].map(p => <span key={p} className={`bp-x x-${p}`} aria-hidden="true" />)}</>
