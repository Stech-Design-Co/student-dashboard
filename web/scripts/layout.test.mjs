// Moving Blueprint's panes about: npm test
import test from 'node:test'
import assert from 'node:assert/strict'
import { ATRIUM_LAYOUT as A, CELL_IDS, DEFAULT_LAYOUT as D, EMAILS_LAYOUT as E, MAIL_IDS, LIQUID_LAYOUT as L, canSplit, move, places, step, validLayout, withSplits } from '../src/components/Panes/layout.ts'

test('a pane dropped on half of another takes that half', () => {
  const l = move(D, 'usage', 'calendar', 'bottom')
  assert.equal(places(l), 'agenda,assignments,exams|calendar,usage|todo,emails')
  assert.deepEqual(l[1].cells.map(c => c.h), [1, 1])
  assert.equal(places(move(D, 'usage', 'assignments', 'top')), 'agenda,usage,assignments,exams|calendar|todo,emails')
})
test('dropping it where it already is changes nothing, sizes included', () => {
  assert.equal(move(D, 'exams', 'assignments', 'bottom'), D); assert.equal(move(D, 'exams', 'exams', 'top'), D); assert.equal(move(D, 'calendar', 'assignments', 'right'), D)
})
test('a fourth column is refused; moving a whole column is not', () => {
  assert.equal(canSplit(D, 'exams'), false); assert.equal(move(D, 'exams', 'calendar', 'left'), D)
  assert.equal(canSplit(D, 'calendar'), true); assert.equal(places(move(D, 'calendar', 'exams', 'left')), 'calendar|agenda,assignments,exams|todo,emails,usage')
})
test('whatever is pressed or dropped, every pane stays exactly once and the result can be saved', () => {
  let l = D, seed = 7
  const pick = a => a[(seed = seed * 16807 % 2147483647) % a.length]
  for (let i = 0; i < 3000; i++) {
    l = i % 2 ? step(l, pick(CELL_IDS), pick(['up', 'down', 'left', 'right'])) : move(l, pick(CELL_IDS), pick(CELL_IDS), pick(['top', 'bottom', 'left', 'right']))
    assert.equal(validLayout(JSON.parse(JSON.stringify(l))) !== null, true, `step ${i}: ${JSON.stringify(l)}`)
  }
})
test('the Emails page has room for four columns, and keeps its own four panes', () => {
  assert.equal(places(E), 'news|needs|mail|reply'); assert.equal(places(move(E, 'reply', 'mail', 'bottom')), 'news|needs|mail,reply')
  assert.equal(places(move(move(E, 'news', 'needs', 'bottom'), 'reply', 'needs', 'left')), 'reply|needs,news|mail')
  let l = E, seed = 11
  const pick = a => a[(seed = seed * 16807 % 2147483647) % a.length]
  for (let i = 0; i < 2000; i++) {
    l = i % 2 ? step(l, pick(MAIL_IDS), pick(['up', 'down', 'left', 'right'])) : move(l, pick(MAIL_IDS), pick(MAIL_IDS), pick(['top', 'bottom', 'left', 'right']))
    assert.ok(l.length <= 4 && validLayout(JSON.parse(JSON.stringify(l)), E), `step ${i}: ${JSON.stringify(l)}`)
  }
  assert.equal(validLayout(E), null); assert.equal(validLayout(D, E), null)
})
test('the keyboard can take the calendar to the far left and back', () => {
  let l = step(step(D, 'calendar', 'left'), 'calendar', 'left')
  assert.equal(places(l), 'calendar|agenda,assignments,exams|todo,emails,usage')
  l = step(step(l, 'calendar', 'right'), 'calendar', 'right')
  assert.equal(l.length, 2); assert.equal(places(step(D, 'exams', 'up')), 'agenda,exams,assignments|calendar|todo,emails,usage')
})
test('damaged layouts are refused', () => {
  for (const v of [null, 'x', [], [{ w: 1 }], D.slice(1), [...D, D[0]], [{ ...D[0], w: 0 }, D[1], D[2]], [{ w: 1, cells: [null] }]]) assert.equal(validLayout(v), null)
  assert.ok(validLayout(D)); assert.ok(validLayout(L, L)); assert.equal(validLayout(L), null); assert.equal(validLayout(D, L), null) // Liquid has five panes
})

test("Atrium's old splits carry over, and only theirs", () => {
  const pairs = n => [['assignments', 'exams', n], ['calendar', 'emails', null], ['agenda', 'todo', null]]
  assert.equal(withSplits(A, pairs(null)), null)
  const [left, mid] = withSplits(A, pairs(25)), h = left.cells.map(c => c.h)
  assert.ok(Math.abs(h[0] / (h[0] + h[1]) - 0.25) < 1e-9)
  assert.deepEqual(mid, A[1])
  assert.ok(validLayout(withSplits(A, pairs(25))))
})
