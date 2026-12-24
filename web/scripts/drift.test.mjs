// Blueprint's moving backdrop: npm test
import test from 'node:test'
import assert from 'node:assert/strict'
import { cell, LEVELS } from '../src/components/Blueprint/drift.ts'

const W = 285, H = 100, page = (art, t) => Array.from({ length: W * H }, (_, i) => cell(art, i % W, Math.floor(i / W), t))
const share = l => l.filter(Boolean).length / l.length, strength = c => (c ? (c - 1) % LEVELS + 1 : 0)

for (const art of ['dunes', 'clouds']) test(`${art}: always room and always something, moves, and fades instead of blinking`, () => {
  for (const t of [0, 37, 500, 4000, 86_399]) {
    // Two steps at the highest speed: 0.066 s times 3.
    const a = page(art, t), b = page(art, t + 0.2)
    assert.ok(share(a) > 0.12 && share(a) < 0.7, `filled ${share(a)} at ${t}`)
    assert.ok(a.every(c => Number.isInteger(c) && c >= 0 && c < 256), 'fits what is kept per cell')
    assert.ok(share(a.map((c, i) => c !== b[i])) > 0.005, `moves at ${t}`)
    const jumps = share(a.map((c, i) => Math.abs(strength(c) - strength(b[i])) > 2)); assert.ok(jumps < 0.005, `${jumps} jump at ${t}`)
  }
})

test('a place on the page always shows the same, whichever pane asks', () => {
  assert.deepEqual(page('clouds', 12.5), page('clouds', 12.5)); assert.notDeepEqual(page('clouds', 12.5), page('dunes', 12.5))
})
