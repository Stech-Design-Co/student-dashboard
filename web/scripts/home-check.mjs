// Atrium and Liquid: the line between calendar and emails follows the mouse and the arrow keys, and the calendar opens at 7 AM.
// Atrium also: nested corners are concentric, so the gap between two edges is as wide around the corner as along the sides.
// npm run home:check [folder built with VITE_ALL_THEMES=1] [folder for pictures]   (default: builds the app first)
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, preview } from 'vite'

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), [dist, shots] = process.argv.slice(2)
process.env.VITE_ALL_THEMES = '1' // or neither theme is in the build; a folder of its own, so that no such build is left where the server looks
const made = path.join(web, '.shots', 'all-themes')
if (!dist) await build({ root: web, logLevel: 'error', build: { outDir: made } })
const server = await preview({ root: web, build: { outDir: path.resolve(web, dist ?? made) }, preview: { port: 0, host: '127.0.0.1' } })
const browser = await chromium.launch({ channel: 'msedge' })
if (shots) mkdirSync(shots, { recursive: true })
let failed = 0
await Promise.all(['atrium', 'liquid'].flatMap(theme => [[2560, 1277], [1707, 903]].map(async ([width, height]) => {
  const ctx = await browser.newContext({ viewport: { width, height } }), p = await ctx.newPage()
  await p.clock.install({ time: new Date('2026-11-04T10:30:00') })
  await p.addInitScript(t => { if (!localStorage.getItem('sd.ui.v2')) localStorage.setItem('sd.ui.v2', JSON.stringify({ theme: t })) }, theme)
  await p.goto(server.resolvedUrls.local[0], { waitUntil: 'networkidle' }); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(900)
  if (theme === 'atrium') {
    const bad = await p.evaluate(() => {
      // How far a squircle (exponent 4) stays off its box's corner, along the diagonal. A radius over half the box counts as half.
      const cut = (e, b) => Math.min(parseFloat(getComputedStyle(e).borderTopRightRadius), b.width / 2, b.height / 2) * (1 - 2 ** -0.25) * Math.SQRT2
      const pairs = [['.cal-panel', '.cal-nav'], ['.cal-nav', '.cn:last-child'], ['.usage', '.seg.sm'], ['.usage .seg.sm', '.sg:last-child'], ['.cal-panel .seg', '.sg:last-child'], ['.hd-r', '.sg', 'left']]
      return pairs.flatMap(([o, i, left]) => {
        const O = document.querySelector(`.gl${o}, ${o}`), I = O?.querySelector(i); if (!I) return [`${o} > ${i}: not found`]
        const a = O.getBoundingClientRect(), b = I.getBoundingClientRect(), x = left ? b.left - a.left : a.right - b.right, y = b.top - a.top, round = Math.hypot(x, y) + cut(I, b) - cut(O, a)
        return Math.abs(x - y) < 1.5 && Math.abs(round - (x + y) / 2) > 0.8 ? [`${o} > ${i}: ${((x + y) / 2).toFixed(1)} px along the side, ${round.toFixed(1)} around the corner`] : []
      })
    })
    if (await p.evaluate(() => getComputedStyle(document.querySelector('.hd-r'), '::before').cornerShape !== getComputedStyle(document.querySelector('.hd-r')).cornerShape)) bad.push('the bar at the top right: its edge has another shape than its corners')
    if (bad.length) failed++
    console.log(`${bad.length ? 'FAIL' : 'ok  '} ${theme} ${width}: corners concentric${bad.map(b => `\n     ${b}`).join('')}`)
  }
  const line = p.getByRole('separator', { name: 'Resize calendar and email highlights' })
  const at = async () => { const b = await line.boundingBox(); return b.y + b.height / 2 }
  // How far the 7 AM line is from where it belongs: one pad below the top of the scroller.
  const off = () => p.evaluate(() => { const s = document.querySelector('.wk-scroll'), c = s.querySelector('.col'); return c.getBoundingClientRect().top + c.offsetHeight * 7 / 24 - s.getBoundingClientRect().top - c.offsetTop })
  const seven = await off(), b = await line.boundingBox(), x = b.x + b.width / 2, y = await at(), miss = []
  await p.mouse.move(x, y); await p.mouse.down()
  for (const d of [-60, -140, 70]) { await p.mouse.move(x, y + d, { steps: 4 }); miss.push(Math.round(await at() - (y + d))) }
  if (shots) await p.screenshot({ path: path.join(shots, `${theme}-${width}.png`) })
  await p.mouse.move(x, y - 60); await p.mouse.up(); await p.waitForTimeout(300)
  const y0 = await at(); await line.focus(); await p.keyboard.press('ArrowUp'); await p.waitForTimeout(200)
  const step = y0 - await at(), room = await p.evaluate(() => document.querySelector('.cc, .pn-col:has(> .calendar)').clientHeight), kept = await off()
  const ok = miss.every(m => Math.abs(m) <= 2) && step > 0 && Math.abs(step - room * 0.02) < room * 0.012 && Math.abs(seven) <= 1 && Math.abs(kept) <= 1.5
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${theme} ${width}: line minus mouse ${miss.join(', ')} px; arrow key moves ${step.toFixed(1)} px (2% is ${(room * 0.02).toFixed(1)}); 7 AM off by ${seven.toFixed(1)} px, after a resize ${kept.toFixed(1)}`)
  await ctx.close()
})))
await browser.close(); await server.close()
process.exit(failed ? 1 : 0)
