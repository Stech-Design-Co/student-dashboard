// Builds, serves, screenshots six states and fails on layout breaks (PLAN §11).
import { createRequire } from 'node:module'
import { spawn, execSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const here = path.dirname(fileURLToPath(import.meta.url))
const web = path.resolve(here, '..')
const out = path.resolve(web, '../reference/screenshots')
mkdirSync(out, { recursive: true })

execSync('npx vite build', { cwd: web, stdio: 'inherit' })
const PORT = 4174
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { cwd: web, stdio: 'ignore' })
await new Promise(r => setTimeout(r, 2500))

const cases = [
  { name: '2560x1440-week-bars', w: 2560, h: 1440, url: '/' },
  { name: '2560x1600-week-bars', w: 2560, h: 1600, url: '/' },
  { name: '1920x1080-week-bars', w: 1920, h: 1080, url: '/' },
  { name: '2560x1440-month', w: 2560, h: 1440, url: '/', click: 'button[aria-label="Month"]' },
  { name: '2560x1440-gauges-hot', w: 2560, h: 1440, url: '/?session=95&weekly=80', click: 'button[aria-label="Gauges"]' },
  { name: '2560x1440-rings-hot', w: 2560, h: 1440, url: '/?session=95&weekly=80', click: 'button[aria-label="Rings"]' },
]

const failures = []
const browser = await chromium.launch()
for (const c of cases) {
  const ctx = await browser.newContext({ viewport: { width: c.w, height: c.h }, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`))
  page.on('console', m => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  await page.goto(`http://localhost:${PORT}${c.url}`, { waitUntil: 'networkidle' })
  await page.evaluate(() => Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 3000))]))
  if (c.click) { await page.click(c.click); await page.waitForTimeout(600) }
  await page.waitForTimeout(1000) // let mount animations finish
  await page.screenshot({ path: path.join(out, `${c.name}.png`) })

  const r = await page.evaluate(() => {
    const de = document.documentElement
    const col = sel => [...document.querySelectorAll(`${sel} > .gl`)]
    const tops = ['.lc', '.cc', '.ac', '.rc'].map(s => Math.round(col(s)[0]?.getBoundingClientRect().top ?? -1))
    const bottoms = ['.lc', '.cc', '.ac', '.rc'].map(s => { const a = col(s); return Math.round(a[a.length - 1]?.getBoundingClientRect().bottom ?? -1) })
    const clipped = [...document.querySelectorAll('.tg')].filter(tg => {
      const d = tg.querySelector('.d'); return tg.scrollWidth > tg.clientWidth || (d && d.getBoundingClientRect().width > tg.clientWidth)
    }).length
    return { scrollW: de.scrollWidth, scrollH: de.scrollHeight, iw: innerWidth, ih: innerHeight, tops, bottoms, clipped }
  })
  const bad = []
  if (r.scrollW > r.iw || r.scrollH > r.ih) bad.push(`page scrolls (${r.scrollW}x${r.scrollH} in ${r.iw}x${r.ih})`)
  if (Math.max(...r.tops) - Math.min(...r.tops) > 1) bad.push(`tops misaligned ${r.tops}`)
  if (Math.max(...r.bottoms) - Math.min(...r.bottoms) > 1) bad.push(`bottoms misaligned ${r.bottoms}`)
  if (r.clipped) bad.push(`${r.clipped} clipped tags`)
  if (errors.length) bad.push(...errors)
  console.log(`${bad.length ? 'FAIL' : 'ok  '} ${c.name}  tops=${r.tops} bottoms=${r.bottoms}${bad.length ? '\n     ' + bad.join('\n     ') : ''}`)
  if (bad.length) failures.push(c.name)
  await ctx.close()
}
await browser.close()
server.kill()
process.exit(failures.length ? 1 : 0)
