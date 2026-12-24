// How long the heavy semester takes: opening, switching pages, dragging, ticking. npm run speed:check
// Real clock, processor slowed 4 times so slow spots show. Numbers are medians in milliseconds until the next painted frame.
import { chromium } from 'playwright-core'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, preview } from 'vite'

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), dist = mkdtempSync(path.join(tmpdir(), 'speed-'))
process.env.VITE_DATA_SOURCE = 'mock'
await build({ root: web, logLevel: 'error', build: { outDir: dist, emptyOutDir: true } })
const server = await preview({ root: web, build: { outDir: dist }, preview: { port: 0, host: '127.0.0.1' } })
const url = `${server.resolvedUrls.local[0]}?state=heavy`, browser = await chromium.launch({ channel: 'msedge' })
const med = l => Math.round([...l].sort((a, b) => a - b)[l.length >> 1])

for (const theme of ['blueprint', 'atrium', 'liquid']) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } }), p = await ctx.newPage(), t = {}
  const add = (k, v) => (t[k] ??= []).push(v)
  await p.addInitScript(x => { localStorage.setItem('sd.themes', '1'); if (!localStorage.getItem('sd.ui.v2')) localStorage.setItem('sd.ui.v2', JSON.stringify({ theme: x })) }, theme)
  await (await ctx.newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: 4 })
  /** From the click until the page has drawn what `sel` asks for. */
  const timed = (js, sel) => p.evaluate(async ([js, sel]) => { const a = performance.now(); (0, eval)(js); do await new Promise(r => requestAnimationFrame(() => setTimeout(r))); while (sel && !document.querySelector(sel)); return performance.now() - a }, [js, sel])
  const nav = i => `document.querySelectorAll('nav[aria-label="Pages"] button, [aria-label="Page"] button')[${i}].click()`
  for (let i = 0; i < 3; i++) { await p.goto(url); await p.locator('.cal-title').waitFor(); add('open', await p.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0].startTime)) }
  for (let i = 0; i < 3; i++) {
    for (const [n, name, sel] of [[1, 'to assignments', '.assignments-pg'], [2, 'to emails', '.emails-pg'], [3, 'to planner', '.planner-pg'], [0, 'to home', '.cal-title']]) { add(name, await timed(nav(n), sel)); await p.waitForTimeout(400) }
  }
  await timed(nav(1), '.assignments-pg'); await p.waitForTimeout(500)
  const btn = s => `[...document.querySelectorAll('.pg button')].find(b => b.textContent === '${s}').click()`
  for (let i = 0; i < 3; i++) { add('show all 80', await timed(btn('All'))); await p.waitForTimeout(500); add('by class', await timed(btn('By class'))); await p.waitForTimeout(500); add('by week', await timed(btn('By week'))); await p.waitForTimeout(400); await timed(btn('Open')); await p.waitForTimeout(500) }
  await timed(btn('All')); await p.waitForTimeout(500)
  for (const c of 'design') { add('a letter in search', await timed(`(() => { const i = document.querySelector('.pg-search'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, i.value + '${c}'); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)); await p.waitForTimeout(300) }
  await timed(nav(3), '.planner-pg'); await p.waitForTimeout(500)
  for (let i = 0; i < 3; i++) { add('plan one', await timed(`document.querySelector('.pg [data-act="plan"]').click()`)); await p.waitForTimeout(400) }
  // Dragging: how long each frame takes while a row is carried over the list.
  const box = await p.locator('.pg-side li').nth(2).boundingBox(), to = await p.locator('.pl-zone li').first().boundingBox()
  await p.mouse.move(box.x + 150, box.y + 10); await p.mouse.down(); await p.mouse.move(box.x + 100, box.y + 14, { steps: 3 })
  await p.evaluate(() => { window.f = []; let last = performance.now(); const go = n => { f.push(n - last); last = n; window.r = requestAnimationFrame(go) }; window.r = requestAnimationFrame(go) })
  for (let i = 0; i < 60; i++) await p.mouse.move(to.x + 200, to.y + 5 + (i * 7) % 320)
  const f = await p.evaluate(() => { cancelAnimationFrame(r); return f.slice(1) }); await p.mouse.up()
  t['frame while dragging'] = f; const worst = [...f].sort((a, b) => a - b)[Math.floor(f.length * 0.95)]
  console.log(`${theme.padEnd(10)} ${Object.entries(t).map(([k, v]) => `${k} ${med(v)}`).join(' | ')} (19 of 20 frames under ${Math.round(worst)}, ${f.length} frames)`)
  await ctx.close()
}
await browser.close(); await server.close(); rmSync(dist, { recursive: true, force: true })
