// The docs, as the app's Docs page reads them: npm test
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { inline, parse } from '../src/components/Docs/markdown.ts'

const docs = new URL('../../docs/', import.meta.url), read = f => readFileSync(new URL(f, docs), 'utf8')
const listed = [...readFileSync(new URL('../src/components/Docs/open.ts', import.meta.url), 'utf8').matchAll(/docs\/([\w-]+\.md)\?raw/g)].map(m => m[1])
const all = b => b.flatMap(x => [x, ...(x.t === 'note' ? all(x.blocks) : x.t === 'list' ? x.items.flatMap(all) : [])])
const texts = b => all(b).flatMap(x => (x.t === 'p' || x.t === 'h' ? [x.text] : x.t === 'table' ? [...x.head, ...x.rows.flat()] : []))
const flat = s => inline(s).flatMap(x => (typeof x === 'string' || x.t === 'code' ? [x] : [x, ...(x.t === 'a' ? [] : flat(x.text))]))

test('the page has the six guides', () => assert.equal(listed.length, 6))
for (const f of readdirSync(docs).filter(f => f.endsWith('.md'))) {
  const blocks = parse(read(f))
  if (listed.includes(f)) test(`${f}: nothing of its Markdown is left standing`, () => {
    assert.equal(blocks[0].t, 'h'); assert.equal(blocks.filter(b => b.t === 'h' && b.level === 1).length, 1)
    for (const s of texts(blocks)) for (const x of flat(s)) if (typeof x === 'string') assert.doesNotMatch(x, /\*\*|```|`|\]\(|^#|^\|/, s)
    assert.equal(all(blocks).filter(b => b.t === 'code').length, (read(f).match(/^\s*(>\s*)?```/gm) ?? []).length / 2)
    for (const t of all(blocks).filter(b => b.t === 'table')) for (const r of t.rows) assert.equal(r.length, t.head.length, r.join(' | '))
  })
  test(`${f}: its links lead somewhere`, () => {
    for (const s of texts(blocks)) for (const x of flat(s)) if (x.t === 'a' && !/^https?:/.test(x.to)) {
      const [file, hash] = x.to.split('#')
      assert.ok(!file || existsSync(new URL(file, docs)), `${f}: ${x.to}`)
      if (hash) assert.ok(parse(read(file || f)).some(b => b.t === 'h' && b.id === hash), `${f}: no heading ${x.to}`)
    }
  })
}
test('connect.md has what the page looks for', () => {
  const b = parse(read('connect.md')), heads = b.filter(x => x.t === 'h')
  assert.ok(heads.some(h => h.level === 2 && h.text.startsWith('1.')))
  const from = b.findIndex(x => x.t === 'h' && x.text.startsWith('2.')), to = b.findIndex((x, i) => i > from && x.t === 'h' && x.level === 2), part = b.slice(from, to)
  const programs = part.filter(x => x.t === 'h' && x.level === 3), code = part.filter(x => x.t === 'code')
  assert.ok(programs.length >= 9 && code.length === programs.length, `${programs.length} programs, ${code.length} codes`)
  for (const c of code) { assert.ok(c.text.includes('https://my-server.example.ts.net/mcp') && c.text.includes('<key>'), c.text); if (c.text.startsWith('{')) JSON.parse(c.text) }
})
test('the compose file in self-hosting.md is as strict as the repo\'s own', () => {
  const lines = s => s.split('\n').map(l => l.replace(/#.*/, '').trim()).filter(Boolean)
  const own = lines(readFileSync(new URL('../../compose.yaml', import.meta.url), 'utf8')), given = parse(read('self-hosting.md')).flatMap(b => all([b])).find(b => b.t === 'code' && b.text.includes('\nservices:')).text
  const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version
  assert.ok(given.includes(`image: ghcr.io/stech-design-co/student-dashboard:${version}\n`))
  for (const l of own.filter(l => /^(restart|mem_limit|pids_limit|cap_drop|security_opt|- "127)/.test(l))) assert.ok(lines(given).includes(l), l)
})
