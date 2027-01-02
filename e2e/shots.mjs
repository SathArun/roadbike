/** Takes the pictures in the README. Usage: npm run build && npm run shots */
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const require = createRequire(import.meta.url)
const load = () => {
  try { return require('playwright') } catch {
    return require(join(execSync('npm root -g').toString().trim(), 'playwright'))
  }
}
const { chromium } = load()
const out = join(import.meta.dirname, '../docs')
mkdirSync(out, { recursive: true })
const browser = await chromium.launch()

async function shot(name, size, save, steps) {
  const page = await (await browser.newContext({ viewport: size, deviceScaleFactor: 2, reducedMotion: 'reduce' })).newPage()
  await page.addInitScript((s) => localStorage.setItem('roadbike', JSON.stringify({ v: 1, off: [], mode: 'explore', guided: true, ...s })), save)
  await page.goto(`file://${join(import.meta.dirname, '../dist/index.html')}`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('canvas')
  await page.evaluate(() => document.fonts.ready)
  await steps(page)
  await page.waitForTimeout(1500)
  await page.screenshot({ path: join(out, `${name}.png`) })
}
const phone = { width: 390, height: 760 }
await Promise.all([
  shot('spread', { width: 1200, height: 680 }, {}, async (p) => { await p.fill('#spread', '100'); await p.evaluate(() => document.activeElement.blur()) }),
  shot('braking', phone, {}, async (p) => { await p.click('#show-brake'); await p.fill('#squeeze', '40'); await p.evaluate(() => document.activeElement.blur()) }),
  shot('inside', phone, {}, async (p) => { await p.click('#show-hub'); await p.click('#look-hub-catches') }),
  shot('workshop', phone, { mode: 'workshop' }, (p) => p.click('#strip')),
  shot('puncture', phone, { mode: 'workshop', off: ['front-axle', 'front-wheel', 'front-tyre', 'front-tube'], job: { kind: 'puncture', side: 'front', hole: 215, search: 205, bar: 0 } }, async () => {}),
  shot('chain', phone, { mode: 'workshop', job: { kind: 'chain', side: 'rear', checked: true, begun: true, scrubbed: 0.4, wiped: 0, oiled: 0, buffed: 0, oil: null } }, async () => {}),
  shot('pads', phone, { mode: 'workshop', off: ['front-axle', 'front-wheel'], job: { kind: 'pads', side: 'front', pushed: 2, firm: 0 } }, async () => {}),
])
await browser.close()
