import { useEffect, useRef } from 'react'
import { useUi } from '../../data/DataProvider.tsx'
import { ARTS, frame, type Art } from './drift.ts'

/** Fills room that would be empty with quiet, moving characters. Blueprint only. Each frame is drawn once, as a tile, and then only repeated.
 *  It rests while the tab or the texture itself is out of sight, and stands still for people who ask for less motion. */
export function Drift({ art = 'waves' }: { art?: Art }) {
  const { ui } = useUi(), { mode } = ui.themes.blueprint
  return ui.theme === 'blueprint' ? <Texture key={mode + art} art={art} /> : null
}

function Texture({ art }: { art: Art }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const { cols, rows, frames, ms } = ARTS[art], c = ref.current!, g = c.getContext('2d')!, calm = matchMedia('(prefers-reduced-motion: reduce)')
    let tiles: (CanvasPattern | null)[] = [], scale = '', seen = false, timer = 0
    const draw = () => {
      const px = devicePixelRatio || 1, w = Math.round(c.clientWidth * px), h = Math.round(c.clientHeight * px)
      if (!w || !h) return
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
      const css = getComputedStyle(c), size = parseFloat(css.fontSize) * px, cw = Math.max(4, Math.round(size * 0.78)), ch = Math.round(size * 1.3)
      if (scale !== `${size} ${css.color}`) { scale = `${size} ${css.color}`; tiles = [] }
      const t = calm.matches ? 0 : Math.floor(Date.now() / ms) % frames
      tiles[t] ??= (() => {
        const tile = document.createElement('canvas'); tile.width = cw * cols; tile.height = ch * rows
        const d = tile.getContext('2d')!; d.font = `${size}px ${css.fontFamily}`; d.fillStyle = css.color; d.textAlign = 'center'; d.textBaseline = 'middle'
        frame(t, art).forEach((row, y) => [...row].forEach((k, x) => { if (k !== ' ') d.fillText(k, (x + 0.5) * cw, (y + 0.5) * ch) }))
        return g.createPattern(tile, 'repeat')
      })()
      g.clearRect(0, 0, w, h); g.fillStyle = tiles[t]!; g.fillRect(0, 0, w, h)
    }
    const run = () => { clearInterval(timer); if (!seen || document.hidden) return; draw(); if (!calm.matches) timer = window.setInterval(draw, ms) }
    const view = new IntersectionObserver(([e]) => { seen = e.isIntersecting; run() }), size = new ResizeObserver(draw)
    view.observe(c); size.observe(c); document.addEventListener('visibilitychange', run); calm.addEventListener('change', run)
    return () => { clearInterval(timer); view.disconnect(); size.disconnect(); document.removeEventListener('visibilitychange', run); calm.removeEventListener('change', run) }
  }, [art])
  return <canvas ref={ref} className="drift" aria-hidden="true" />
}
