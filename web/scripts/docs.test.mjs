// The guides in docs/: links between them, and the lines that people copy. npm test   (the website itself: npm run docs:check)
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'

const docs = new URL('../../docs/', import.meta.url), read = f => readFileSync(new URL(f, docs), 'utf8').replaceAll('\r', '')
const bare = s => s.replace(/^\s*```[\s\S]*?^\s*```/gm, '')
/** As GitHub makes it, and docs/.vitepress/config.ts. */
const slug = s => s.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-')
const heads = f => [...bare(read(f)).matchAll(/^#+ (.+)$/gm)].map(m => slug(m[1]))
const codes = s => [...s.matchAll(/^( *)```\w*\n([\s\S]*?)^ *```/gm)].map(([, pad, text]) => text.split('\n').map(l => l.slice(pad.length)).join('\n'))

for (const f of readdirSync(docs).filter(f => f.endsWith('.md'))) test(`${f}: its links lead somewhere`, () => {
  for (const [, to] of bare(read(f)).matchAll(/\]\(([^)\s]+)\)/g)) if (!/^https?:/.test(to)) {
    const [file, hash] = to.split('#')
    assert.ok(!file || existsSync(new URL(file, docs)), `${f}: ${to}`)
    if (hash) assert.ok(heads(file || f).includes(hash), `${f}: no heading ${to}`)
  }
})
test('what the app links to is there', () => {
  assert.ok(existsSync(new URL('connect.md', docs)))
  assert.ok(heads('agents.md').includes('messages-to-you'))
})
test('connect.md has what the box fills in', () => {
  const part = read('connect.md').split(/^## /m).find(s => s.startsWith('2.')), programs = part.match(/^### /gm).length, lines = codes(part)
  assert.ok(programs >= 9 && lines.length === programs, `${programs} programs, ${lines.length} codes`)
  for (const c of lines) { assert.ok(c.includes('https://my-server.example.ts.net/mcp') && c.includes('<key>'), c); if (c.startsWith('{')) JSON.parse(c) }
})
test('the compose file in self-hosting.md is as strict as the repo\'s own', () => {
  const lines = s => s.split('\n').map(l => l.replace(/#.*/, '').trim()).filter(Boolean)
  const own = lines(readFileSync(new URL('../../compose.yaml', import.meta.url), 'utf8')), given = codes(read('self-hosting.md')).find(c => c.includes('\nservices:'))
  const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version
  assert.ok(given.includes(`image: ghcr.io/stech-design-co/student-dashboard:${version}\n`))
  for (const l of own.filter(l => /^(restart|mem_limit|pids_limit|cap_drop|security_opt|- "127)/.test(l))) assert.ok(lines(given).includes(l), l)
})
