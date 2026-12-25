import assert from 'node:assert/strict'
import test from 'node:test'
import { parseDate, parseTime } from '../src/components/Fields/parse.ts'

const now = new Date(2026, 11, 25, 10)
test('dates as typed', () => {
  for (const [typed, date] of [['12/28', '2026-12-28'], ['12/28/2026', '2026-12-28'], ['12/28/27', '2027-12-28'], ['dec 28', '2026-12-28'], ['Dec. 28th', '2026-12-28'], ['28 december', '2026-12-28'],
    ['Mon, Dec 28, 2026', '2026-12-28'], ['2026-12-28', '2026-12-28'], ['today', '2026-12-25'], ['Tomorrow', '2026-12-26'], ['sept 3', '2027-09-03'], ['dec28', '2026-12-28']]) assert.equal(parseDate(typed, now), date, typed)
})
test('without a year: the coming one, unless it went by in the last 30 days', () => {
  assert.equal(parseDate('12/12', now), '2026-12-12')
  assert.equal(parseDate('1/5', now), '2027-01-05')
  assert.equal(parseDate('11/1', now), '2027-11-01')
  assert.equal(parseDate('12/30', new Date(2027, 0, 3)), '2026-12-30')
  assert.equal(parseDate('2/29', now), '2028-02-29')
})
test('what is no date', () => { for (const t of ['', 'soon', '13/1', '2/30', 'de 5', 'dec', '12/28/202', '2026-02-29', 'march2026']) assert.equal(parseDate(t, now), null, t) })
test('times as typed', () => {
  for (const [typed, time] of [['7:45', '07:45'], ['745', '07:45'], ['7:45p', '19:45'], ['7:45 PM', '19:45'], ['7 pm', '19:00'], ['19:45', '19:45'], ['1945', '19:45'], ['noon', '12:00'], ['midnight', '00:00'],
    ['12 AM', '00:00'], ['12p', '12:00'], ['7', '07:00'], ['07.05', '07:05'], ['11:59 p.m.', '23:59']]) assert.equal(parseTime(typed), time, typed)
  for (const t of ['', 'soon', '25:00', '7:75', '13pm', '7m', '12345']) assert.equal(parseTime(t), null, t)
})
