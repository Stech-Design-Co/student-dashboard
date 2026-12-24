// Frame times while something moves, in Edge on the real graphics card. node scripts/smooth-check.mjs [address] [name filter]
import { chromium } from 'playwright-core'

const [base = 'http://127.0.0.1:5181', only = ''] = process.argv.slice(2)
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] })
const SIZES = [[2560, 1277, 1], [1707, 903, 1.5]], blueprint = { theme: 'blueprint' }, liquid = { theme: 'liquid' }
const center = async l => { const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2] }
const RUNS = {
  idle: { ui: blueprint },
  'drag to-do': { ui: blueprint, grab: p => p.getByRole('button', { name: 'Move to-do' }) },
  'drag calendar': { ui: blueprint, grab: p => p.getByRole('button', { name: 'Move calendar' }) },
  'liquid idle': { ui: liquid },
  'liquid line': { ui: liquid, grab: p => p.getByRole('separator', { name: 'Resize calendar and email highlights' }) },
  'liquid sidebar': { ui: liquid, every: [20, p => p.locator('.lq-collapse').click({ force: true })] },
  'liquid scroll': { ui: liquid, wheel: '.wk-scroll' },
}
for (const [name, run] of Object.entries(RUNS)) for (const [width, height, deviceScaleFactor] of SIZES) {
  if (!name.includes(only)) continue
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor }), p = await ctx.newPage()
  await p.addInitScript(u => { localStorage.setItem('sd.themes', '1'); localStorage.setItem('sd.ui.v2', JSON.stringify(u)) }, run.ui)
  await p.goto(`${base}/?state=busy`, { waitUntil: 'networkidle' }); await p.waitForTimeout(800)
  let x = width / 2, y = height / 2
  if (run.grab) { [x, y] = await center(run.grab(p)); await p.mouse.move(x, y); await p.mouse.down() }
  if (run.wheel) { [x, y] = await center(p.locator(run.wheel)); await p.mouse.move(x, y) }
  await p.evaluate(() => { window.__f = []; let l = performance.now(); const go = t => { __f.push(t - l); l = t; window.__r = requestAnimationFrame(go) }; requestAnimationFrame(go) })
  const t0 = Date.now()
  for (let i = 0; Date.now() - t0 < 2500; i++) {
    const a = (Date.now() - t0) / 400
    if (run.grab) await p.mouse.move(x + (width / 2 - x) * Math.min(1, i / 60) + 180 * Math.sin(a), y + 160 * Math.sin(a * 1.3))
    else if (run.wheel) { await p.mouse.wheel(0, Math.sin(a) * 60); await p.waitForTimeout(8) }
    else { if (run.every && i % run.every[0] === 0) await run.every[1](p); await p.waitForTimeout(25) }
  }
  const f = (await p.evaluate(() => { cancelAnimationFrame(__r); return __f })).slice(2).sort((a, b) => a - b), at = q => f[Math.floor(f.length * q)].toFixed(1)
  const gpu = await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl'), e = g?.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL).slice(0, 60) : 'none' })
  console.log(`${name.padEnd(15)} ${width}: ${f.length} frames, middle ${at(0.5)} ms, 95% under ${at(0.95)}, worst ${at(0.9999)}, over 20 ms: ${f.filter(t => t > 20).length}   ${gpu}`)
  if (run.grab) { await p.keyboard.press('Escape'); await p.mouse.up() }
  await ctx.close()
}
await browser.close()
