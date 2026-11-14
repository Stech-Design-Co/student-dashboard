// Browser zoom changes innerWidth (CSS px) but not outerWidth, so outer/inner reads the zoom factor.
// It is exposed as --zoom on <html> and tokens.css feeds it into the root size: without it the
// vw-based root shrinks in step with the zoom and Ctrl+ does nothing.
// ponytail: docked devtools or a browser side panel inflate the ratio; off-level ratios (over 2% from a zoom level) fall back to 1.
const LEVELS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5]

export function measureZoom(outer: number, inner: number): number {
  if (!(outer > 0) || !(inner > 0)) return 1
  const r = outer / inner
  const best = LEVELS.reduce((a, b) => (Math.abs(b - r) < Math.abs(a - r) ? b : a))
  return Math.abs(best - r) / best <= 0.02 ? best : 1
}

export function watchZoom() {
  const set = () => document.documentElement.style.setProperty('--zoom', String(measureZoom(window.outerWidth, window.innerWidth)))
  set()
  window.addEventListener('resize', set)
}
