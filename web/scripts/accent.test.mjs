// Accents you pick yourself: npm test
import test from 'node:test'
import assert from 'node:assert/strict'
import { accentValues, contrast, fromHsv, isHex, readHex, remember, toHsv, validRecent } from '../src/components/Blueprint/accent.ts'

test('any colour can be read, in both modes', () => {
  const steps = ['00', '22', '44', '66', '77', '88', 'aa', 'cc', 'ee', 'ff']
  for (const r of steps) for (const g of steps) for (const b of steps) for (const mode of ['dark', 'light']) {
    const c = `#${r}${g}${b}`, v = accentValues(c, mode), ground = mode === 'dark' ? '#0a0a0a' : '#f9f9f9'
    assert.ok(contrast(v.fill, ground) >= 3 && contrast(v.fill, mode === 'dark' ? '#2b2b2b' : ground) >= 3 && contrast(v.text, ground) >= 4.5 && contrast(v.ink, v.fill) >= 4.5, `${c} ${mode} ${JSON.stringify(v)}`)
  }
})
test('a colour that reads well is used exactly as picked', () => {
  assert.equal(accentValues('#7dd3fc', 'dark').fill, '#7dd3fc'); assert.equal(accentValues('#7dd3fc', 'dark').text, '#7dd3fc')
  assert.equal(accentValues('#5b21b6', 'light').fill, '#5b21b6'); assert.equal(accentValues('#5b21b6', 'light').text, '#5b21b6')
})
test('only reds move the late tags', () => {
  for (const c of ['#e11d48', '#ff0000', '#c7123d']) assert.equal(accentValues(c, 'dark').reddish, true, c)
  for (const c of ['#ff3300', '#fa5d19', '#22c55e', '#3b82f6', '#a855f7', '#c8c8c8', '#ec4899']) assert.equal(accentValues(c, 'dark').reddish, false, c)
})
test('recent colours: newest first, five, no repeats, rubbish left out', () => {
  const five = ['#000001', '#000002', '#000003', '#000004', '#000005']
  assert.deepEqual(remember('#000006', five), ['#000006', ...five.slice(0, 4)])
  assert.deepEqual(remember('#000003', five), ['#000003', '#000001', '#000002', '#000004', '#000005'])
  assert.deepEqual(validRecent(['#000001', 'red', null, '#000001', '#00000', 7]), ['#000001']); assert.deepEqual(validRecent('x'), [])
  assert.equal(isHex('#12345g'), false)
})
test('the picker gives back the very colour it was given', () => {
  for (let i = 0; i < 0x1000000; i += 4099) { const c = `#${i.toString(16).padStart(6, '0')}`; assert.equal(fromHsv(toHsv(c)), c) }
  assert.equal(fromHsv([360, 1, 1]), '#ff0000'); assert.deepEqual(toHsv('#000000'), [0, 0, 0])
})
test('a hex can be typed or pasted loosely', () => {
  for (const t of ['#22C55E', ' 22c55e ', '22C55e']) assert.equal(readHex(t), '#22c55e')
  assert.equal(readHex('#0f8'), '#00ff88'); for (const t of ['', '#12345', 'green', '#22c55e80']) assert.equal(readHex(t), null)
})
