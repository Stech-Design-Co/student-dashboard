// Pictures of the same pages from two builds, to see what a change altered by accident.
// node scripts/compare.mjs <outDir> <name>=<built folder> [<name>=<built folder>]   (ONLY=regex for some of them; Atrium and Liquid only in folders built with VITE_ALL_THEMES=1)
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { preview } from 'vite'

const [out, ...builds] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const SIZES = { 1440: [1440, 810], 1920: [1920, 1080], 2560: [2560, 1440], phone: [390, 844] }
const THEMES = { atrium: { theme: 'atrium' }, liquid: { theme: 'liquid' }, 'blueprint-dark': { theme: 'blueprint' }, 'blueprint-light': { theme: 'blueprint', themes: { blueprint: { mode: 'light' } } } }
const view = n => p => p.locator(`.cal-ctl button[aria-label="${n}"]`).click({ force: true })
const STATES = { home: null, month: view('Month'), day: view('Day'), settings: async p => { const me = p.locator('.bp-me'); if (await me.count()) { await me.click(); await p.waitForTimeout(250); await p.click('.bp-profile >> text=All settings'); await p.click('.pop-nav >> text=Appearance') } else await p.locator('button:text-is("Settings"), button[aria-label="Settings"]').first().click({ force: true }) }, event: p => p.locator('.wev.evt').first().evaluate(e => e.click()), busy: null }
const jobs = []
const servers = await Promise.all(builds.map(async b => {
  const [name, dir] = b.split('='), s = await preview({ root: path.dirname(dir), build: { outDir: path.resolve(dir) }, preview: { port: 0, host: '127.0.0.1' } })
  for (const size in SIZES) for (const theme in THEMES) for (const state in STATES) if (new RegExp(process.env.ONLY ?? '').test(`${size}-${theme}-${state}`)) jobs.push({ name, url: s.resolvedUrls.local[0], size, theme, state })
  return s
}))
const browser = await chromium.launch({ channel: 'msedge' })
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let j; (j = jobs.shift());) {
    const [width, height] = SIZES[j.size], ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' }), p = await ctx.newPage()
    p.setDefaultTimeout(8000)
    await p.clock.install({ time: new Date('2026-11-04T10:30:00') })
    await p.addInitScript(ui => { localStorage.setItem('sd.ui.v2', JSON.stringify(ui)) }, THEMES[j.theme])
    try {
      await p.goto(j.url + (j.state === 'busy' ? '?state=busy' : '')); await p.locator('.cal-title').waitFor(); await p.evaluate(() => document.fonts.ready)
      await STATES[j.state]?.(p); await p.waitForTimeout(1500)
    } catch (e) { console.log('FAIL', j.name, j.size, j.theme, j.state, e.message.split('\n')[0]) }
    await p.screenshot({ path: path.join(out, `${j.size}-${j.theme}-${j.state}--${j.name}.png`) })
    await ctx.close()
  }
}))
await browser.close(); await Promise.all(servers.map(s => s.close()))
process.exit(0)
