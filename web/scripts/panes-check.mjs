// Movable panes: drag a line, pick a pane up and put it down, Escape, the arrow keys, the reset, and what is left after a reload.
// npm run panes:check [built folder] [folder for pictures] [theme]   (default: builds the app first)
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, preview } from 'vite'

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), [dist, shots, only = ''] = process.argv.slice(2)
if (!dist) await build({ root: web, logLevel: 'error' })
const server = await preview({ root: web, build: { outDir: path.resolve(web, dist ?? 'dist') }, preview: { port: 0, host: '127.0.0.1' } })
const browser = await chromium.launch({ channel: 'msedge' })
if (shots) mkdirSync(shots, { recursive: true })
let failed = 0
const THEMES = ['blueprint'].filter(t => t.includes(only))
await Promise.all(THEMES.flatMap(theme => [[2560, 1277, 1], [1707, 903, 1.5], [1280, 800, 1]].map(async ([width, height, deviceScaleFactor]) => {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor }), p = await ctx.newPage(), wrong = [], ok = (is, what) => { if (!is) wrong.push(what) }
  p.on('pageerror', e => wrong.push(e.message))
  await p.clock.install({ time: new Date('2026-11-04T10:30:00') })
  await p.addInitScript(t => { if (!localStorage.getItem('sd.ui.v2')) localStorage.setItem('sd.ui.v2', JSON.stringify({ theme: t })) }, theme)
  const open = async () => { await p.goto(server.resolvedUrls.local[0], { waitUntil: 'networkidle' }); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(600) }
  await open()
  /** Column by column, and whether the panes cover each other or stick out. */
  const read = () => p.evaluate(() => {
    const cells = [...document.querySelectorAll('.pn-c')].map(e => ({ id: e.className.replace('pn-c ', ''), r: e.getBoundingClientRect() })), bad = []
    for (const a of cells) { if (a.r.left < -1 || a.r.right > innerWidth + 1 || a.r.bottom > innerHeight + 1 || a.r.width < 60 || a.r.height < 60) bad.push(a.id + ' sticks out'); for (const b of cells) if (a !== b && a.r.left < b.r.right - 1 && b.r.left < a.r.right - 1 && a.r.top < b.r.bottom - 1 && b.r.top < a.r.bottom - 1) bad.push(`${a.id} over ${b.id}`) }
    for (const e of document.querySelectorAll('.pn-pane')) if (e.querySelector('.panel-head') && e.scrollWidth > e.clientWidth + 1) bad.push(e.parentElement.className + ' too wide inside')
    return { cols: [...document.querySelectorAll('.pn-col')].map(c => [...c.children].filter(x => x.matches('.pn-c')).map(x => x.className.replace('pn-c ', '')).join()).join('|'), bad: bad.join('; ') }
  })
  /** No pane in the hand or on its way any more, however busy the computer is: the next grab would miss a grip that still moves. */
  const still = () => p.waitForFunction(() => !document.documentElement.dataset.lift && !document.querySelector('.pn-pane:is(.held, .landing)'))
  const box = id => p.locator(`.pn-c.${id}`).boundingBox(), shot = n => shots && p.screenshot({ path: path.join(shots, `${theme}-${width}-${n}.png`) })
  const first = await read(); ok(!first.bad, first.bad)
  // A line between two columns follows the mouse, and only its two neighbours change.
  const line = p.locator('.pn-panes .splitter.sideways').first(), l = await line.boundingBox(), x = l.x + l.width / 2, y = l.y + l.height / 2, by = width * (x > width * 0.6 ? -0.03 : 0.03) // away from the narrow side, which may be at its smallest
  await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + by, y, { steps: 5 }); await shot('line'); await p.mouse.up()
  const moved = await line.boundingBox(); ok(Math.abs(moved.x - l.x - by) <= 2, `line off by ${(moved.x - l.x - by).toFixed(1)}`)
  // Pick assignments up, over the lower half of the email pane, and let go.
  const lift = async (id, over, fx, fy) => {
    const a = await box(id), b = await box(over); await p.mouse.move(a.x + a.width / 2, a.y + 9); await p.mouse.down()
    await p.mouse.move(b.x + b.width * fx, b.y + b.height * fy, { steps: 8 })
  }
  await lift('assignments', 'emails', 0.5, 0.8); await p.waitForTimeout(200); await shot('held')
  await p.keyboard.press('Escape'); await p.mouse.up(); await still(); ok((await read()).cols === first.cols, 'Escape did not put it back')
  await lift('assignments', 'emails', 0.5, 0.8); await p.mouse.up(); await still(); await shot('landed')
  const down = await read(); ok(/emails,assignments/.test(down.cols), `landed at ${down.cols}`); ok(!down.bad, down.bad)
  // From the keyboard: one up.
  await p.getByRole('button', { name: 'Move assignments' }).focus(); await p.keyboard.press('ArrowUp'); await still()
  const up = await read(); ok(/assignments,emails/.test(up.cols), `arrow key: ${up.cols}`); ok(!up.bad, up.bad)
  await open(); const again = await read(); ok(again.cols === up.cols, `after a reload: ${again.cols}`)
  if (theme === 'blueprint') { await p.click('.bp-me'); await p.click('.bp-profile >> text=All settings') } else await p.getByRole('button', { name: 'Settings', exact: true }).first().click(); await p.click('.pop-nav >> text=Appearance'); await p.locator('.pop-body >> text=Pane places').waitFor(); await p.waitForTimeout(250); await shot('settings')
  await p.getByRole('button', { name: 'Reset pane places', exact: true }).click({ timeout: 3000 }).catch(() => wrong.push('no reset')); await still()
  const back = await read(); ok(back.cols === first.cols, `reset: ${back.cols}`)
  if (wrong.length) failed++
  console.log(`${wrong.length ? 'FAIL' : 'ok  '} ${theme} ${width} ${wrong.join(' / ')}`)
  await ctx.close()
})))
await browser.close(); await server.close()
process.exit(failed ? 1 : 0)
