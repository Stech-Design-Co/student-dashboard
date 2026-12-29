// The docs website in a real browser: every page and link, search, nothing from elsewhere, and the box on "Connect an agent" that fills in address and key.
// npm run docs:check [-- https://the-real-address/]   Without an address it builds the site first. Pictures land in .shots/docs-*.png.
import { chromium } from 'playwright-core'
import { execSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), docs = path.resolve(web, '..', 'docs'), dist = path.join(docs, '.vitepress', 'dist'), out = path.join(web, '.shots')
mkdirSync(out, { recursive: true })
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' }
let site = process.argv[2], server
if (!site) {
  execSync('npm run build', { cwd: docs, stdio: ['ignore', 'ignore', 'inherit'] })
  const base = /<link rel="icon"[^>]*href="([^"]+)icon\.svg"/.exec(readFileSync(path.join(dist, 'index.html'), 'utf8'))[1]
  server = createServer((req, res) => { // as GitHub Pages does it: /connect is connect.html
    const at = decodeURIComponent(new URL(req.url, 'http://x').pathname), to = at.startsWith(base) ? at.slice(base.length) || 'index.html' : ''
    const file = [to, `${to}.html`].map(f => path.join(dist, f)).find(f => f.startsWith(dist) && path.extname(f) && existsSync(f))
    res.writeHead(file ? 200 : 404, { 'Content-Type': TYPES[path.extname(file ?? '')] ?? 'text/plain' }).end(file && readFileSync(file))
  })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  site = `http://127.0.0.1:${server.address().port}${base}`
}
const PAGES = ['', ...readdirSync(docs).filter(f => f.endsWith('.md') && f !== 'index.md').map(f => f.slice(0, -3))]
const ADDRESS = 'https://my-server.example.ts.net', KEY = 'sd_made-up_for_this_check_0123456789_abcdefghijkl'.slice(0, 46), MINE = 'https://alex.example.ts.net:8443'
const browser = await chromium.launch({ channel: 'msedge' })
let failed = 0
/** A browser of its own for each part. asked: every request it made. */
async function part(name, run, tries = false) { // tries: it does what the browser should block, which the console says
  const bad = [], ctx = await browser.newContext({ viewport: { width: 1707, height: 903 } }), p = await ctx.newPage(), asked = []
  ctx.setDefaultTimeout(8000)
  await ctx.addInitScript(() => { let kept = ''; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { kept = t }, readText: async () => kept } }) })
  p.on('request', r => asked.push(r)); p.on('pageerror', e => bad.push(`page error: ${e.message}`)); p.on('console', m => m.type() === 'error' && !tries && bad.push(`console: ${m.text()}`))
  const go = async to => { await p.goto('about:blank'); await p.goto(site + to); await p.locator('.VPContent').waitFor(); await p.waitForTimeout(400) }
  try { await run({ p, go, asked, ok: (is, what) => { if (!is) bad.push(what) } }) } catch (e) { bad.push(e.message.split('\n').slice(0, 4).join(' ')) }
  if (!tries) for (const r of asked) if (!/^(data|blob|about):/.test(r.url()) && !r.url().startsWith(site)) bad.push(`asked elsewhere: ${r.url()}`)
  await ctx.close()
  if (bad.length) failed++
  console.log(`${bad.length ? 'FAIL' : 'ok  '} ${name}${[...new Set(bad)].map(b => `\n     ${b}`).join('')}`)
}
const box = p => ({ address: p.getByLabel('Your dashboard’s address'), key: p.getByLabel('Your key'), said: () => p.locator('.cb-said').innerText(), code: () => p.locator('.vp-doc pre').allInnerTexts() })

const parts = [
  ...['dark', 'light'].map(mode => part(`pages, ${mode}`, async ({ p, go, ok }) => {
    await p.addInitScript(m => { if (location.protocol !== 'about:') localStorage.setItem('vitepress-theme-appearance', m) }, mode)
    for (const page of PAGES) {
      await p.setViewportSize({ width: 1707, height: 903 }); await go(page)
      ok(await p.evaluate(() => document.documentElement.classList.contains('dark')) === (mode === 'dark'), `${page}: not ${mode}`)
      ok(await p.locator('.vp-doc h1, .VPHero h1').count() === 1, `${page}: no title`)
      ok(await p.evaluate(async () => { const all = [...document.images]; for (const i of all) i.loading = 'eager'; await Promise.all(all.map(i => i.decode().catch(() => {}))); return all.every(i => i.naturalWidth) }), `${page}: a picture is missing`)
      if (mode === 'dark') for (const href of await p.evaluate(() => [...document.querySelectorAll('.VPContent a[href*="#"]')].map(a => a.href))) {
        const [to, hash] = href.split('#'); if (!to.startsWith(site) || !hash) continue
        const text = await p.evaluate(async to => (await fetch(to)).text(), to)
        ok(text.includes(`id="${decodeURIComponent(hash)}"`), `${page}: no heading for ${href}`)
      }
      for (const width of [2560, 1707, 1280]) { await p.setViewportSize({ width, height: 903 }); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${page}: too wide at ${width}`) }
      await p.setViewportSize({ width: 1707, height: 903 }); await p.screenshot({ path: path.join(out, `docs-${page || 'home'}-${mode}.png`) })
    }
  })),
  part('search', async ({ p, go, ok }) => {
    await go(''); await p.keyboard.press('Control+k'); await p.locator('.VPLocalSearchBox input').fill('passkey'); await p.locator('.VPLocalSearchBox .result').first().waitFor()
    ok((await p.locator('.VPLocalSearchBox .results').innerText()).includes('Hosting it yourself'), 'search finds passkey'); await p.screenshot({ path: path.join(out, 'docs-search.png') })
  }),
  part('box, typed', async ({ p, go, ok, asked }) => {
    await go('connect'); const b = box(p), before = await b.code()
    ok(before.filter(c => c.includes(`${ADDRESS}/mcp`) && c.includes('<key>')).length >= 9, `the commands wait: ${before.length}`)
    await b.address.fill('alex.example.ts.net:8443/mcp?x=1'); await b.key.fill(` ${KEY} `)
    const after = await b.code()
    ok(!after.join().match(/my-server|<key>/) && after.filter(c => c.includes(`${MINE}/mcp`) && c.includes(KEY)).length >= 9, `all filled in: ${after[0]}`)
    ok((await b.said()).startsWith('Filled in'), await b.said()); await p.locator('.cb').scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(out, 'docs-box-filled.png') })
    const first = p.locator('.vp-doc div[class*="language-"]', { hasText: 'claude mcp add' }).first(); await first.hover(); await first.locator('button.copy').click(); await p.waitForTimeout(200)
    ok((await p.evaluate(() => navigator.clipboard.readText())).trim() === `claude mcp add --transport http dashboard ${MINE}/mcp --header "Authorization: Bearer ${KEY}"`, 'copied as it is filled in')
    await p.locator('.VPDocAsideOutline a', { hasText: 'Cursor' }).click(); await p.goBack(); await p.waitForTimeout(500); ok(await b.key.inputValue() !== '' && !(await b.code()).join().includes('<key>'), 'still filled in after a link to a heading and Back')
    await b.key.fill(KEY.slice(0, -1)); ok((await b.said()).includes('whole key') && (await b.code()).join().includes('<key>'), 'a key cut off while copying')
    await b.key.fill('sd_ two parts'); ok((await b.said()).includes('whole key') && (await b.code()).join().includes('<key>'), 'half a key fills in nothing')
    await b.address.fill(''); await b.key.fill(''); ok(JSON.stringify(await b.code()) === JSON.stringify(before), 'emptied, it is as before')
    for (const odd of ['javascript:alert(1)', 'https://', 'file:///etc/passwd', 'not an address', 'https://$(id).example', 'https://a.example;id', 'https://`id`.example', "https://a'b.example", 'https://a&b.example', 'https://good.example@bad.example', 'alex@example.edu', 'https:/a.example', 'https://https://a.example', 'http//a.example', '42', 'dashboard']) { await b.address.fill(odd); ok((await b.said()).includes('isn’t an address') && (await b.code()).join().includes(ADDRESS), `refused: ${odd}, ${await b.said()}`) }
    for (const [odd, is] of [['https://a.example/"; rm -rf ~ #', 'https://a.example'], ['localhost:8787', 'http://localhost:8787'], ['http://nas:8787/', 'http://nas:8787'], ['http://192.168.1.5:8787', 'http://192.168.1.5:8787'], ['[::1]:8787', 'http://[::1]:8787']]) { await b.address.fill(odd); const c = (await b.code()).join('\n'); ok(c.includes(`${is}/mcp`) && !c.includes('rm -rf'), `${odd} becomes ${is}`) }
    // Where the key must not be: the address bar, storage, a request, and the page after leaving it.
    await b.address.fill(MINE); await b.key.fill(KEY)
    ok(!p.url().includes('sd_') && !(await p.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, history.state, document.cookie]))).includes('sd_'), 'the key is kept nowhere')
    await p.locator('.VPSidebar').getByText('What agents can do').click(); await p.waitForURL(/agents/); await p.goBack(); await p.locator('.cb').waitFor(); await p.waitForTimeout(300)
    ok(await box(p).key.inputValue() === '' && (await box(p).code()).join().includes('<key>'), 'gone after leaving the page')
    await box(p).key.fill(KEY); await p.goto('about:blank'); await p.goBack(); await p.locator('.cb').waitFor(); await p.waitForTimeout(300)
    ok(await box(p).key.inputValue() === '', 'and after the back button')
    ok(!asked.some(r => `${r.url()}${r.postData() ?? ''}${JSON.stringify(r.headers())}`.includes('sd_made')), 'no request had it')
  }),
  part('box, sent along', async ({ p, go, ok }) => {
    await go(`connect#address=${encodeURIComponent(MINE)}`)
    ok(!p.url().includes('#') && !p.url().includes('alex'), `taken out of the address bar: ${p.url()}`)
    ok((await p.locator('.cb-sent').innerText()).includes(MINE) && !(await box(p).code()).join().includes('alex.example'), 'shown, and nothing filled in yet')
    await p.waitForTimeout(500); ok(await p.locator('.cb').evaluate(e => { const r = e.getBoundingClientRect(); return r.top > 60 && r.bottom < innerHeight }), 'and on screen'); await p.screenshot({ path: path.join(out, 'docs-box-sent.png') })
    await p.getByRole('button', { name: 'Use it' }).click()
    ok((await box(p).code()).join().includes(`${MINE}/mcp`) && await box(p).key.evaluate(e => e === document.activeElement), 'used, and on to the key')
    await go(`connect#address=${encodeURIComponent(MINE)}`); await p.getByRole('button', { name: 'Type my own' }).click()
    ok(await box(p).address.inputValue() === '' && await box(p).address.evaluate(e => e === document.activeElement), 'or an empty field')
    for (const odd of ['javascript:alert(1)', 'https%3A%2F%2F%24(id).example', '%E0%A4%A', '']) { await go(`connect#address=${odd}`); ok(await p.locator('.cb-sent').count() === 0 && !p.url().includes('#'), `not offered: ${odd}`) }
    await go('connect#cursor'); ok(p.url().endsWith('#cursor') && await p.locator('#cursor').evaluate(e => { const y = e.getBoundingClientRect().top; return y > 0 && y < 300 }), 'a link to one program still works')
  }),
  part('nothing gets out', async ({ p, go, ok }) => { // the browser's rule, tried from inside the page
    await go('connect')
    const tried = await p.evaluate(async () => { const to = 'https://elsewhere.invalid/x', no = []; addEventListener('securitypolicyviolation', e => no.push(e.effectiveDirective)); await fetch(to).catch(() => {}); new Image().src = to; const f = document.createElement('form'); f.action = to; f.method = 'post'; document.body.append(f); f.submit(); await new Promise(r => setTimeout(r, 500)); return no })
    ok(['connect-src', 'img-src', 'form-action'].every(x => tried.includes(x)), `blocked: ${tried}`)
  }, true),
]
await Promise.all(parts)
await browser.close(); server?.close()
process.exit(failed ? 1 : 0)
