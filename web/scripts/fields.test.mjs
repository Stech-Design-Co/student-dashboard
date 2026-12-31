// contracts/typed.json: what the server makes of the same texts too (api/typed.py).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parseDate, parseTime } from '../src/components/Fields/parse.ts'

const { today, dates, times } = JSON.parse(readFileSync(new URL('../../contracts/typed.json', import.meta.url), 'utf8'))
const now = new Date(`${today}T10:00`)
test('dates as typed', () => { for (const [typed, date] of dates) assert.equal(parseDate(typed, now), date, typed) })
test('the coming year, or the one just gone, around New Year', () => assert.equal(parseDate('12/30', new Date(2027, 0, 3)), '2026-12-30'))
test('times as typed', () => { for (const [typed, time] of times) assert.equal(parseTime(typed), time, typed) })
