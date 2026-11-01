// Seeds the local API (api/data/state.json) with the full mock snapshot dated from today.
// Run with the API stopped: npm run api:seed
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeSnapshot } from '../src/data/mock/fixtures.ts'

const out = resolve(dirname(fileURLToPath(import.meta.url)), '../../api/data/state.json')
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, JSON.stringify({ snapshot: makeSnapshot(new Date()), applied: [] }, null, 2))
console.log(`seeded ${out}`)
