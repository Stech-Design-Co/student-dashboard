// Builds, serves, screenshots six states and fails on layout breaks (PLAN §11).
import { createRequire } from 'node:module'
import { spawn, execSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright-core')
const here = path.dirname(fileURLToPath(import.meta.url))
const web = path.resolve(here, '..')
const out = path.resolve(web, '../design/screenshots')
mkdirSync(out, { recursive: true })

execSync('npx vite build', { cwd: web, stdio: 'inherit' })
const PORT = 4174
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { cwd: web, stdio: 'ignore', shell: true })
await new Promise(r => setTimeout(r, 2500))

// Real page viewports (.claude/project/architecture.md): monitors 2560x1277 CSS at 1x, laptop 1707x903 CSS at 1.5x.
const M = { w: 2560, h: 1277, dpr: 1, tag: 'monitor' }
const L = { w: 1707, h: 903, dpr: 1.5, tag: 'laptop' }
const cases = [
  { ...M, name: 'monitor-2560x1277-week-bars', url: '/' },
  { ...L, name: 'laptop-1707x903-week-bars', url: '/' },
  { ...M, name: 'monitor-2560x1277-month', url: '/', click: 'button[aria-label="Month"]' },
  { ...L, name: 'laptop-1707x903-month', url: '/', click: 'button[aria-label="Month"]' },
  { ...M, name: 'monitor-2560x1277-gauges-hot', url: '/?session=95&weekly=80', click: 'button[aria-label="Gauges"]' },
  { ...M, name: 'monitor-2560x1277-rings-hot', url: '/?session=95&weekly=80', click: 'button[aria-label="Rings"]' },
  { ...M, name: 'monitor-2560x1277-liquid', url: '/', liquid: true },
  { ...L, name: 'laptop-1707x903-liquid', url: '/', liquid: true },
  { ...L, name: 'laptop-1707x903-liquid-collapsed', url: '/', liquid: true, click: 'button[aria-label="Collapse sidebar"]' },
]

const failures = []
const browser = await chromium.launch({ channel: 'msedge' }) // ponytail: Edge ships with Windows; no browser download
for (const c of cases) {
  const ctx = await browser.newContext({ viewport: { width: c.w, height: c.h }, deviceScaleFactor: c.dpr })
  const page = await ctx.newPage()
  if (c.liquid) await page.addInitScript(() => { localStorage.setItem('sd.themes', '1'); if (!localStorage.getItem('sd.ui.v2')) localStorage.setItem('sd.ui.v2', JSON.stringify({ theme: 'liquid' })) })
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
    const col = sel => { const c = document.querySelectorAll('.pn-col'); return [...(c.length ? c[['.lc', '.cc', '.rc'].indexOf(sel)]?.querySelectorAll('.gl') ?? [] : document.querySelectorAll(`${sel} > .gl`))] }
    const tops = ['.lc', '.cc', '.rc'].map(s => Math.round(col(s)[0]?.getBoundingClientRect().top ?? -1))
    const bottoms = ['.lc', '.cc', '.rc'].map(s => { const a = col(s); return Math.round(a[a.length - 1]?.getBoundingClientRect().bottom ?? -1) })
    const clipped = [...document.querySelectorAll('.tg')].filter(tg => {
      const d = tg.querySelector('.d'); return tg.scrollWidth > tg.clientWidth || (d && d.getBoundingClientRect().width > tg.clientWidth)
    }).length
    return { scrollW: de.scrollWidth, scrollH: de.scrollHeight, iw: innerWidth, ih: innerHeight, tops, bottoms, clipped }
  })
  const bad = []
  if (r.scrollW > r.iw || r.scrollH > r.ih) bad.push(`page scrolls (${r.scrollW}x${r.scrollH} in ${r.iw}x${r.ih})`)
  // Liquid's columns are deliberately not flush: the tray floats and the calendar sits on the base.
  if (!c.liquid && Math.max(...r.tops) - Math.min(...r.tops) > 1) bad.push(`tops misaligned ${r.tops}`)
  if (!c.liquid && Math.max(...r.bottoms) - Math.min(...r.bottoms) > 1) bad.push(`bottoms misaligned ${r.bottoms}`)
  if (r.clipped) bad.push(`${r.clipped} clipped tags`)
  if (errors.length) bad.push(...errors)
  console.log(`${bad.length ? 'FAIL' : 'ok  '} ${c.name}  tops=${r.tops} bottoms=${r.bottoms}${bad.length ? '\n     ' + bad.join('\n     ') : ''}`)
  if (bad.length) failures.push(c.name)
  await ctx.close()
}
await browser.close()
execSync(`taskkill /pid ${server.pid} /T /F`, { stdio: 'ignore' }) // server.kill() stops only the shell on Windows, leaving vite running
process.exit(failures.length ? 1 : 0)
