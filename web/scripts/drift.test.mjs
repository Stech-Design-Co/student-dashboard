// Blueprint's moving texture: npm test
import test from 'node:test'
import assert from 'node:assert/strict'
import { COLS, FRAMES, ROWS, frame } from '../src/components/Blueprint/drift.ts'

test('the loop closes, moves every step, and is mostly empty room, points and ticks', () => {
  const all = Array.from({ length: FRAMES }, (_, t) => frame(t).join(''))
  assert.equal(frame(FRAMES).join(''), all[0]); assert.equal(all[0].length, COLS * ROWS)
  const change = all.map((f, t) => [...f].filter((c, i) => c !== all[(t + 1) % FRAMES][i]).length / f.length)
  assert.ok(Math.min(...change) > 0.02 && Math.max(...change) < 0.6, `cells that change per step: ${change.map(n => n.toFixed(2))}`)
  const text = all.join('').replaceAll(' ', ''), quiet = [...text].filter(c => ".'|".includes(c)).length / text.length
  assert.ok(text.length / all.join('').length < 0.6 && quiet > 0.55, `filled ${text.length / all.join('').length}, quiet ${quiet}`)
})
