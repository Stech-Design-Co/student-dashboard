// Blueprint's moving textures: npm test
import test from 'node:test'
import assert from 'node:assert/strict'
import { ARTS, frame } from '../src/components/Blueprint/drift.ts'

for (const [art, { cols, rows, frames }] of Object.entries(ARTS)) test(`${art}: the loop closes, moves every step, and leaves room`, () => {
  const all = Array.from({ length: frames }, (_, t) => frame(t, art).join(''))
  assert.equal(frame(frames, art).join(''), all[0]); assert.ok(all.every(f => f.length === cols * rows))
  const step = all.map((f, t) => [...f].filter((c, i) => c !== all[(t + 1) % frames][i]).length / f.length)
  assert.ok(Math.min(...step) > 0.01 && Math.max(...step) < 0.6, `cells that change per step: ${step.map(n => n.toFixed(2))}`)
  assert.ok(Math.max(...step) < 3 * Math.min(...step), `no jump where the loop closes: ${step.map(n => n.toFixed(2))}`)
  const filled = all.join('').replaceAll(' ', '').length / all.join('').length
  assert.ok(filled > 0.08 && filled < 0.62, `filled ${filled}`)
})
