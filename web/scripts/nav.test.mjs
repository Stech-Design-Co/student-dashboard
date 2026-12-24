// Blueprint's sidebar width: npm test
import test from 'node:test'
import assert from 'node:assert/strict'
import { nudge, settle, shownWidth, validNavWidth } from '../src/components/Blueprint/nav.ts'

const full = { navOpen: true, navWidth: 19.5 }
test('let go, it rests on icons only or on a width where names fit', () => {
  assert.deepEqual(settle(7, { navOpen: true, navWidth: 17 }), { navOpen: false, navWidth: 17 })
  assert.deepEqual(settle(11, full), { navOpen: true, navWidth: 14 })
  assert.deepEqual(settle(16.234, full), { navOpen: true, navWidth: 16.2 })
  assert.deepEqual(settle(40, full), full)
})
test('arrow keys go through every width to icons only, and back', () => {
  let n = full; const seen = []
  for (let i = 0; i < 9; i++) { n = nudge(-1, n); seen.push(shownWidth(n)) }
  assert.deepEqual(seen, [18.5, 17.5, 16.5, 15.5, 14.5, 14, 6.2, 6.2, 6.2])
  assert.equal(shownWidth(nudge(1, n)), 14)
  assert.equal(nudge(1, full).navWidth, 19.5)
})
test('a damaged or missing width is the default', () => { for (const v of [undefined, null, '15', NaN, 3, 900, 20]) assert.equal(validNavWidth(v), 17) })
