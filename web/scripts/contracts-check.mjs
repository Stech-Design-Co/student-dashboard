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
  const name = f.replace('.json', '')
  check(name, JSON.parse(readFileSync(path.join(examples, f), 'utf8')), `examples/${f}`)
}
check('snapshot', makeSnapshot(new Date()), 'makeSnapshot(now)')

process.exit(failed ? 1 : 0)
