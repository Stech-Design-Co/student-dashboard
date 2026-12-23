import { useLayoutEffect } from 'react'
import type { UiPrefs } from '../data/DataProvider.tsx'
import { applyTheme } from './Settings/applyTheme.ts'
import './notices.css'

/** Atrium and Liquid when loading fails. Blueprint has its own, inside its frame (BlueprintBoot). */
export function LoadError({ ui, onRetry }: { ui: UiPrefs; onRetry: () => void }) {
  useLayoutEffect(() => applyTheme(ui), [ui])
  return (
    <main className="load-error">
      <div className="gl" role="alert">
        <h1>Couldn’t load your data</h1>
        <p>Your saved changes are still on this device.</p>
        <button type="button" className="gb accent" onClick={onRetry}>Try again</button>
      </div>
    </main>
  )
}
