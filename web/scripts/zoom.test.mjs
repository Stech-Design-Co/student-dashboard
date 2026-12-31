// The zoom, read from the window and from the pixel ratio: npm test
import test from 'node:test'
import assert from 'node:assert/strict'
import { measureZoom, zoomSeen } from '../src/zoom.ts'

/** What the browser reports: a window so many screen pixels big, on a screen of this scale, at this zoom. */
const view = (scale, zoom, [w, h]) => [scale * zoom, Math.round(w / (scale * zoom)), Math.round(h / (scale * zoom))]
const MONITOR = [2560, 1277], LAPTOP = [2560, 1355]
/** One visit after another, each as the browser would report it. */
const follow = (...views) => views.reduce((seen, v) => [...seen, zoomSeen(seen.at(-1) ?? null, ...view(...v))], []).map(s => s.zoom)

test('where the window’s outer and inner widths differ, they say the zoom', () => {
  assert.equal(measureZoom(2560, 2560), 1)
  assert.equal(measureZoom(2576, 2844), 0.9)
  assert.equal(measureZoom(1920, 2880), 2 / 3)
  assert.equal(measureZoom(2560, 1707), 1.5)
  assert.equal(measureZoom(2560, 2100), 1) // a side panel: no zoom level
  assert.equal(measureZoom(0, 0), 1)
})
test('each step of zoom is followed, down and up, on both screens', () => {
  for (const [scale, size] of [[1, MONITOR], [1.5, LAPTOP]]) {
    const steps = [1, 0.9, 0.8, 0.75, 2 / 3, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 1]
    assert.deepEqual(follow(...steps.map(z => [scale, z, size])), steps)
  }
})
test('a step between two that are both screen scales is a zoom, not a screen', () => {
  assert.deepEqual(follow([1, 1, MONITOR], [1, 1.25, MONITOR], [1, 1.5, MONITOR], [1, 2, MONITOR]), [1, 1.25, 1.5, 2])
})
test('a move to another screen keeps the zoom', () => {
  assert.deepEqual(follow([1, 1, MONITOR], [1.5, 1, LAPTOP], [1, 1, MONITOR]), [1, 1, 1])
  assert.deepEqual(follow([1, 1, MONITOR], [1, 0.9, MONITOR], [1.5, 0.9, LAPTOP], [1.5, 1, LAPTOP], [1, 1, MONITOR]), [1, 0.9, 0.9, 1, 1])
  // Not full screen, Windows keeps the window's size in CSS pixels: only the ratio changes.
  assert.deepEqual(follow([1, 1, [1200, 800]], [1.5, 1, [1800, 1200]], [1, 1, [1200, 800]]), [1, 1, 1])
})
test('resizing the window keeps the zoom', () => {
  assert.deepEqual(follow([1, 0.9, MONITOR], [1, 0.9, [1600, 900]], [1, 1, [1600, 900]]), [0.9, 0.9, 1])
})
test('a page opened again keeps what was read', () => {
  const last = zoomSeen(null, ...view(1.5, 1, LAPTOP))
  assert.equal(zoomSeen(last, ...view(1.5, 1, LAPTOP)).zoom, 1)
  assert.equal(zoomSeen(last, ...view(1, 1, MONITOR)).zoom, 1)
})
test('with nothing remembered, only what can’t be a screen’s scale is a zoom', () => {
  for (const [dpr, zoom] of [[1, 1], [1.25, 1], [1.5, 1], [2, 1], [0.9, 0.9], [2 / 3, 2 / 3], [1.1, 1.1], [1.35, 0.9], [1.65, 1.1]]) assert.equal(zoomSeen(null, dpr, 1600, 900).zoom, zoom, `at ${dpr}`)
})
test('a wrong first guess is put right by the next step', () => {
  // Opened at 150% on a 100% screen, which looks like a 150% screen. Zooming to 125% then leaves no level: it is read afresh.
  assert.deepEqual(follow([1, 1.5, MONITOR], [1, 1.25, MONITOR], [1, 1.1, MONITOR]), [1, 1, 1.1])
  // Opened at 90% on the laptop, and back to 100%.
  assert.deepEqual(follow([1.5, 0.9, LAPTOP], [1.5, 1, LAPTOP]), [0.9, 1])
})
