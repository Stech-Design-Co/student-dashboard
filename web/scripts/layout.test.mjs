// Moving Blueprint's panes about: npm test
import test from 'node:test'
import assert from 'node:assert/strict'
import { CELL_IDS, DEFAULT_LAYOUT as D, canSplit, move, places, step, validLayout } from '../src/components/Blueprint/layout.ts'

test('a pane dropped on half of another takes that half', () => {
  const l = move(D, 'usage', 'calendar', 'bottom')
  assert.equal(places(l), 'assignments,exams,todo|calendar,usage|emails,agenda')
  assert.deepEqual(l[1].cells.map(c => c.h), [1, 1])
  assert.equal(places(move(D, 'usage', 'assignments', 'top')), 'usage,assignments,exams,todo|calendar|emails,agenda')
})
test('dropping it where it already is changes nothing, sizes included', () => {
  assert.equal(move(D, 'exams', 'assignments', 'bottom'), D); assert.equal(move(D, 'exams', 'exams', 'top'), D); assert.equal(move(D, 'calendar', 'assignments', 'right'), D)
})
test('a fourth column is refused; moving a whole column is not', () => {
  assert.equal(canSplit(D, 'exams'), false); assert.equal(move(D, 'exams', 'calendar', 'left'), D)
  assert.equal(canSplit(D, 'calendar'), true); assert.equal(places(move(D, 'calendar', 'exams', 'left')), 'calendar|assignments,exams,todo|emails,usage,agenda')
})
test('whatever is pressed or dropped, every pane stays exactly once and the result can be saved', () => {
  let l = D, seed = 7
  const pick = a => a[(seed = seed * 16807 % 2147483647) % a.length]
  for (let i = 0; i < 3000; i++) {
    l = i % 2 ? step(l, pick(CELL_IDS), pick(['up', 'down', 'left', 'right'])) : move(l, pick(CELL_IDS), pick(CELL_IDS), pick(['top', 'bottom', 'left', 'right']))
    assert.equal(validLayout(JSON.parse(JSON.stringify(l))) !== null, true, `step ${i}: ${JSON.stringify(l)}`)
  }
})
test('the keyboard can take the calendar to the far left and back', () => {
  let l = step(step(D, 'calendar', 'left'), 'calendar', 'left')
  assert.equal(places(l), 'calendar|assignments,exams,todo|emails,usage,agenda')
  l = step(step(l, 'calendar', 'right'), 'calendar', 'right')
  assert.equal(l.length, 2); assert.equal(places(step(D, 'exams', 'up')), 'exams,assignments,todo|calendar|emails,usage,agenda')
})
test('damaged layouts are refused', () => {
  for (const v of [null, 'x', [], [{ w: 1 }], D.slice(1), [...D, D[0]], [{ ...D[0], w: 0 }, D[1], D[2]], [{ w: 1, cells: [null] }]]) assert.equal(validLayout(v), null)
  assert.ok(validLayout(D))
})
