import { useLayoutEffect } from 'react'
import type { BlueprintSettings } from '../../data/DataProvider.tsx'

/** Everything Blueprint needs is in blueprint.css, so the other themes' inline values are cleared. */
export function applyBlueprint(mode: BlueprintSettings['mode']) {
  const root = document.documentElement
  root.dataset.theme = 'blueprint'
  root.dataset.mode = mode
  delete root.dataset.backdrop
  for (const p of ['--accent', '--accent-ink', '--pane', '--pane-overlay', '--gi', '--lq-base', '--lq-tray', '--g', '--edge']) root.style.removeProperty(p)
}

/** The empty frame while data loads, or what to do when it can't. */
export function BlueprintBoot({ mode, failed, onRetry }: { mode: BlueprintSettings['mode']; failed: boolean; onRetry: () => void }) {
  useLayoutEffect(() => applyBlueprint(mode), [mode])
  return (
    <main className="bp">
      <BlueprintFrame />
      <div className="bp-side" />
      {failed ? (
        <div className="bp-msg" role="alert">
          <h1 className="h">Couldn’t load your data</h1>
          <p>Your saved changes are still on this device.</p>
          <button type="button" className="gb accent" onClick={onRetry}>Try again</button>
        </div>
      ) : (
        <div className="bp-grid bp-loading" role="status" aria-label="Loading">
          {['assignments', 'exams', 'todo', 'calendar', 'emails', 'usage', 'agenda'].map(c => <div key={c} className={`bp-c ${c}`}><i /><i /><i /></div>)}
        </div>
      )}
    </main>
  )
}

/** The accent crosses where the frame's lines meet. The lines themselves are the frame's background. */
export const BlueprintFrame = () => <>{['tl', 'tm', 'tr', 'bl', 'bm', 'br'].map(p => <span key={p} className={`bp-x x-${p}`} aria-hidden="true" />)}</>
