// Fills the local API's database with the full mock snapshot dated from today: npm run api:seed
// It refuses to replace real changes; `npm run api:seed -- --force` does anyway. DATA_DIR as for the API.
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeSnapshot } from '../src/data/mock/fixtures.ts'

const api = fileURLToPath(new URL('../../api', import.meta.url))
const python = ['.venv/Scripts/python.exe', '.venv/bin/python'].map(p => resolve(api, p)).find(existsSync) ?? 'python'
const done = spawnSync(python, ['-m', 'store', 'seed', ...process.argv.slice(2)], { cwd: api, input: JSON.stringify(makeSnapshot(new Date())), stdio: ['pipe', 'inherit', 'inherit'] })
process.exit(done.status ?? 1)
