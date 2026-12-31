// Liquid's glass: is every text readable on what is really behind it, does it stop drawing when nothing moves, and does it go solid when it should?
// npm run glass:check [folder built with VITE_ALL_THEMES=1] [folder for pictures]   (default: builds the app first)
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
const say = (ok, text) => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`) }

async function open(liquid, { size = [1707, 903], page = '', ...options } = {}) {
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, ...options }), p = await ctx.newPage()
  await p.clock.install({ time: new Date('2026-11-04T10:30:00') })
  await p.addInitScript(l => {
    localStorage.setItem('sd.ui.v2', JSON.stringify({ theme: 'liquid', themes: { liquid: l } }))
    const draw = WebGLRenderingContext.prototype.drawArrays; window.draws = 0
    WebGLRenderingContext.prototype.drawArrays = function (...a) { window.draws++; return draw.apply(this, a) }
  }, liquid)
  await p.goto(server.resolvedUrls.local[0], { waitUntil: 'networkidle' }); await p.evaluate(() => document.fonts.ready)
  if (page === 'settings') await p.getByRole('button', { name: 'Settings' }).click()
  else if (page) await p.getByRole('button', { name: page }).first().click()
  await p.waitForTimeout(1200)
  return { ctx, p }
}

/** The lowest contrasts on screen: each text's colour against the pixels behind it, from a picture taken with the text hidden. */
async function contrast(p) {
  const texts = await p.evaluate(() => {
    // Tags and due events are solid colour, the same with or without glass.
    const solid = e => { for (let q = e; q && q !== document.body; q = q.parentElement) if (/^rgb\(/.test(getComputedStyle(q).backgroundColor)) return true; return false }
    const out = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n; (n = walk.nextNode());) {
      if (!n.data.trim()) continue
      const e = n.parentElement, s = getComputedStyle(e), r = document.createRange(); r.selectNodeContents(n); const b = r.getBoundingClientRect()
      const x = b.x + b.width / 2, y = b.y + b.height / 2, top = document.elementFromPoint(x, y)
      if (b.width < 3 || !top || !(e.contains(top) || top.contains(e)) || solid(e) || s.visibility !== 'visible' || e.closest('[disabled]')) continue
      let a = 1; for (let q = e; q; q = q.parentElement) a *= +getComputedStyle(q).opacity
      out.push({ text: n.data.trim().slice(0, 30), color: s.color, a, big: parseFloat(s.fontSize) >= 24, b: [b.x, b.y, b.width, b.height].map(Math.round) })
    }
    return out
  })
  const style = await p.addStyleTag({ content: '*, *::placeholder { color: transparent !important; transition: none !important }' }), picture = (await p.screenshot()).toString('base64')
  await style.evaluate(e => e.remove())
  return p.evaluate(async ([texts, picture]) => {
    const img = new Image(); img.src = `data:image/png;base64,${picture}`; await img.decode()
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0)
    const one = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    const lum = v => { const [r, g, b] = v.map(x => (x /= 255) <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
    return texts.map(t => {
      one.clearRect(0, 0, 1, 1); one.fillStyle = t.color; one.fillRect(0, 0, 1, 1); const f = [...one.getImageData(0, 0, 1, 1).data], a = f[3] / 255 * t.a
      const x = Math.max(0, t.b[0]), y = Math.max(0, t.b[1]), d = g.getImageData(x, y, Math.max(1, t.b[2]), Math.max(1, t.b[3])).data, all = []
      for (let i = 0; i < d.length; i += 4) { const back = [d[i], d[i + 1], d[i + 2]], l = lum(back), m = lum(back.map((v, k) => v + (f[k] - v) * a)); all.push((Math.max(l, m) + 0.05) / (Math.min(l, m) + 0.05)) }
      all.sort((m, n) => m - n)
      return { text: t.text, ratio: all[Math.floor(all.length * 0.05)], need: t.big ? 3 : 4.5 } // the worst 5% of the pixels behind it
    }).sort((m, n) => m.ratio / m.need - n.ratio / n.need)
  }, [texts, picture])
}

const cases = [
  ...['graphite', 'charcoal', 'slate', 'stone'].flatMap(surface => [[`${surface}, glass 50`, { surface, glass: 50 }], [`${surface}, glass 100`, { surface, glass: 100 }]]),
  ['glass 0', { glass: 0 }], ['sidebar closed', { sidebarOpen: false }], ['big screen', {}, { size: [2560, 1277] }], ['phone, planner', { sidebarOpen: false }, { size: [390, 844], page: 'Daily planner' }],
  ['planner', {}, { page: 'Daily planner' }], ['emails', {}, { page: 'Email highlights' }], ['settings open', {}, { page: 'settings' }],
]
// Four at a time: a software-drawn canvas each.
const queue = [...cases]
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let next; (next = queue.shift());) {
    const [name, liquid, options] = next, { ctx, p } = await open(liquid, options)
    const on = await p.evaluate(() => document.documentElement.dataset.glass === 'on'), before = await p.evaluate(() => window.draws)
    await p.waitForTimeout(700); const drawn = await p.evaluate(() => window.draws) - before
    if (shots) await p.screenshot({ path: path.join(shots, `${name.replace(/[^a-z0-9]+/g, '-')}.png`) })
    const low = await contrast(p), bad = low.filter(t => t.ratio < t.need)
    say(on && before > 0 && drawn === 0 && !bad.length, `${name}: glass ${on ? 'on' : 'OFF'}, ${drawn} draws at rest, ${low.length} texts, lowest ${low[0].ratio.toFixed(2)} "${low[0].text}"${bad.length > 1 ? `; too low: ${bad.slice(0, 8).map(t => `${t.text} ${t.ratio.toFixed(1)}`).join(', ')}` : ''}`)
    await ctx.close()
  }
}))
{
  const { ctx, p } = await open({}, { contrast: 'more' }); say(await p.locator('.lq-gl').count() === 0 && await p.locator('.lq-side').isVisible(), 'more contrast asked for: solid panels, no canvas')
  const low = await contrast(p); say(low[0].ratio >= low[0].need, `solid panels: lowest ${low[0].ratio.toFixed(2)} "${low[0].text}"`); await ctx.close()
}
{
  const { ctx, p } = await open({}); await p.evaluate(() => { document.querySelector('.lq-gl').getContext('webgl').getExtension('WEBGL_lose_context').loseContext() })
  await p.waitForTimeout(300); const gone = await p.evaluate(() => document.documentElement.dataset.glass ?? 'off'); await p.waitForTimeout(1800)
  say(gone === 'off' && await p.evaluate(() => document.documentElement.dataset.glass) === 'on', 'canvas lost: solid meanwhile, then the glass comes back'); await ctx.close()
}
await browser.close(); await server.close()
process.exit(failed ? 1 : 0)
