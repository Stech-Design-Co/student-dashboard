// Ad blockers hide any element whose class or id looks like an advert's. The all-day row was `.ad-row`, so it vanished right after loading.
import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import test from 'node:test'

const AD = /(?<![\w-])(ads?|advert\w*|sponsor\w*|promo|banner)(?![a-z0-9])/i
test('no class name an ad blocker would hide', () => {
  const found = []
  for (const f of globSync('src/**/*.{css,tsx}', { cwd: new URL('..', import.meta.url) })) {
    const text = readFileSync(new URL(`../${f.replaceAll('\\', '/')}`, import.meta.url), 'utf8')
    const names = f.endsWith('.css') ? text.replace(/\/\*[^]*?\*\//g, '').match(/[.#][a-z][\w-]*/gi) ?? [] : [...text.matchAll(/(?:className|id)=(?:"([^"]*)"|\{([^}]*(?:\}[^}]*)*?)\}(?=[\s/>]))/g)].map(m => m[1] ?? (m[2].match(/(['"`])[^]*?\1/g) ?? []).join(' '))
    for (const n of names) if (AD.test(n.replace(/^[.#]/, ''))) found.push(`${f}: ${n}`)
  }
  assert.deepEqual(found, [])
})
