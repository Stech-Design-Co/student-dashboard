// Validates contracts/examples/*.json and the live mock fixtures against the JSON Schemas.
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import Ajv2020 from 'ajv/dist/2020.js'
import addFormats from 'ajv-formats'
import { makeSnapshot } from '../src/data/mock/fixtures.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const contracts = path.resolve(here, '../../contracts')
const BASE = 'https://sid.local/dashboard/'

const ajv = new Ajv2020({ allErrors: true, strict: true })
addFormats(ajv)
for (const f of readdirSync(contracts).filter(f => f.endsWith('.schema.json'))) {
  ajv.addSchema(JSON.parse(readFileSync(path.join(contracts, f), 'utf8')))
}

let failed = 0
const check = (schemaName, data, label) => {
  const validate = ajv.getSchema(BASE + schemaName + '.schema.json')
  if (!validate) { console.error(`no schema ${schemaName}`); failed++; return }
  if (validate(data)) { console.log(`ok   ${label}`); return }
  failed++
  console.error(`FAIL ${label}`)
  for (const e of validate.errors) console.error(`     ${e.instancePath || '/'} ${e.message}`)
}

const examples = path.join(contracts, 'examples')
for (const f of readdirSync(examples).filter(f => f.endsWith('.json'))) {
  const name = f.replace('.json', '').replace(/-.*$/, '') // mutation-event-add.json -> mutation
  check(name, JSON.parse(readFileSync(path.join(examples, f), 'utf8')), `examples/${f}`)
}
// Run the live fixtures on a few dates so weekday-dependent events are all exercised.
for (const d of [new Date(), new Date(2026, 10, 3, 12), new Date(2026, 10, 7, 12)]) {
  const snap = makeSnapshot(d)
  check('snapshot', snap, `makeSnapshot(${d.toDateString()})`)
  // Cross-reference: every event.calendarId must name a calendar in the snapshot; calendar ids unique.
  const ids = new Set(snap.calendars.map(c => c.id))
  if (ids.size !== snap.calendars.length) { failed++; console.error('FAIL duplicate calendar ids') }
  const dangling = snap.events.filter(e => !ids.has(e.calendarId))
  if (dangling.length) { failed++; console.error(`FAIL ${dangling.length} event(s) reference unknown calendarId, e.g. ${dangling[0].id} -> ${dangling[0].calendarId}`) }
  else console.log(`ok   calendarId cross-reference (${snap.events.length} events, ${ids.size} calendars)`)
}
// Same check on the snapshot example.
{
  const ex = JSON.parse(readFileSync(path.join(examples, 'snapshot.json'), 'utf8'))
  const ids = new Set(ex.calendars.map(c => c.id))
  const dangling = ex.events.filter(e => !ids.has(e.calendarId))
  if (dangling.length) { failed++; console.error('FAIL examples/snapshot.json dangling calendarId') } else console.log('ok   examples/snapshot.json calendarId cross-reference')
}

process.exit(failed ? 1 : 0)
