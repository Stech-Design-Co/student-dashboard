import { useEffect, useRef, useState } from 'react'
import type { LiquidSettings } from '../../data/DataProvider.tsx'
import { startGlass, type GlassPage } from './glassPage.ts'

/** People who ask their system for less transparency or more contrast get solid panels (liquid.css), and so does a browser without WebGL. */
const SOLID = '(prefers-reduced-transparency: reduce), (prefers-contrast: more)'

export function LiquidGlass({ surface, glass }: Pick<LiquidSettings, 'surface' | 'glass'>) {
  const [solid, setSolid] = useState(() => matchMedia(SOLID).matches)
  useEffect(() => { const q = matchMedia(SOLID), f = () => setSolid(q.matches); q.addEventListener('change', f); return () => q.removeEventListener('change', f) }, [])
  const [round, setRound] = useState(0) // a lost canvas can't be used again: the next one is a new element
  return solid ? null : <Canvas key={round} surface={surface} glass={glass} onLost={() => setTimeout(() => setRound(n => (n < 3 ? n + 1 : n)), 1000)} />
}

function Canvas({ surface, glass, onLost }: Pick<LiquidSettings, 'surface' | 'glass'> & { onLost: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null), page = useRef<GlassPage | null>(null)
  useEffect(() => {
    try { page.current = startGlass(ref.current!, onLost) } catch (e) { console.info('[glass] solid panels instead:', (e as Error).message) }
    return () => { page.current?.stop(); page.current = null }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => page.current?.set(surface, glass / 100), [surface, glass])
  return <canvas ref={ref} className="lq-gl" aria-hidden="true" />
}
