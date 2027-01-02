/**
 * Checks that the app works without touch or sight: an automatic audit of every screen,
 * a whole session using only the keyboard, and sound that stays off until asked for.
 * Usage: npm run access
 */
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const require = createRequire(import.meta.url)
const load = () => {
  try { return require('playwright') } catch {
    return require(join(execSync('npm root -g').toString().trim(), 'playwright'))
  }
}
const { chromium, devices } = load()
const axe = require.resolve('axe-core/axe.min.js')
const out = join(tmpdir(), 'roadbike-access')
execSync(`npx vite build --mode e2e --outDir ${out} --emptyOutDir`, { stdio: 'pipe' })
const browser = await chromium.launch()

async function open(options) {
  const { defaultBrowserType: _, ...rest } = options
  const page = await (await browser.newContext({ ...rest, reducedMotion: 'reduce' })).newPage()
  page.setDefaultTimeout(15000)
  // Counts every sound that gets started.
  await page.addInitScript(() => {
    window.sounds = 0
    for (const C of [OscillatorNode, AudioBufferSourceNode]) {
      const start = C.prototype.start
      C.prototype.start = function (...a) { window.sounds++; return start.apply(this, a) }
    }
  })
  await page.goto(`file://${out}/index.html`, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => window.__bike?.rig.objects.size === 39)
  return page
}
const state = (page, key) => page.evaluate((k) => { const v = window.__bike.store.getState()[k]; return v instanceof Set ? v.size : v }, key)

/** Every screen, checked against WCAG 2.2 AA as far as a program can. */
async function audit(name, options) {
  const page = await open(options)
  await page.addScriptTag({ path: axe })
  const problems = []
  const check = async (screen) => {
    const found = await page.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }))
    if (screen === 'parts list') {
      // The checker counts buttons behind an open dialog as covering it. Test the real thing.
      const hit = await page.evaluate(() => {
        const b = document.querySelector('#close'), r = b.getBoundingClientRect()
        return r.height >= 44 && [0.15, 0.5, 0.85].every((x) => [0.1, 0.5, 0.9]
          .every((y) => b.contains(document.elementFromPoint(r.left + r.width * x, r.top + r.height * y))))
      })
      if (!hit) problems.push('parts list: Close button is covered')
      found.violations = found.violations.filter((v) => !(v.id === 'target-size' && v.nodes.every((n) => n.target[0] === '#close')))
    }
    for (const v of found.violations) problems.push(`${screen}: ${v.id} (${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}) ${v.nodes[0].any.map((a) => a.message).join(' ').slice(0, 200)}`)
    // Text must never be wider than the screen, nor controls off it.
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) problems.push(`${screen}: scrolls sideways`)
    const spill = await page.evaluate(() => {
      const r = [...document.querySelectorAll('.view button')].map((b) => b.getBoundingClientRect())
      return r.some((a, i) => a.right > innerWidth || (r[i + 1] && a.right > r[i + 1].left))
    })
    if (spill) problems.push(`${screen}: buttons overlap`)
  }
  await check('guide')
  await page.click('.guide button')
  await check('start')
  await page.click('#find')
  await check('parts list')
  await page.getByRole('button', { name: 'Chain', exact: true }).click()
  await check('card')
  await page.click('#done')
  for (const show of ['drive', 'gears', 'brake', 'headset', 'bracket', 'hub']) {
    await page.click(`#show-${show}`)
    await check(show)
    if (show === 'hub') { await page.click('#look-hub-catches'); await check('hub: catches') }
    await page.click('#end-show')
  }
  await page.click('#workshop')
  await check('workshop')
  await page.click('#strip')
  await page.click('#hint')
  await check('hint')
  await page.click('#rebuild')
  await page.evaluate(() => window.__bike.store.getState().select(null))
  await page.click('#job')
  await check('job: choose')
  await page.click('#job-rear')
  await check('job: move')
  const still = () => page.waitForFunction(() => !window.__bike.rig.busy)
  for (let i = 0; i < 4; i++) { await page.click('#act'); await still() }
  await check('job: find')
  await page.evaluate(() => window.__bike.store.getState().repair({ found: true }))
  await check('job: thorn')
  await page.click('#thorn')
  await check('job: fix')
  await page.click('#new-tube')
  for (let i = 0; i < 2; i++) { await page.click('#act'); await still() }
  await check('job: pump')
  await page.click('#stop-job')
  await page.click('#rebuild'); await still()
  await page.evaluate(() => window.__bike.store.getState().select(null))
  await page.click('#job-pads')
  await check('pads: choose')
  await page.click('#job-front')
  for (let i = 0; i < 2; i++) { await page.click('#act'); await still() }
  await check('pads: push')
  for (let i = 0; i < 3; i++) await page.click('#push')
  await page.click('#act'); await still()
  await check('pads: compare')
  await page.click('#metal')
  for (let i = 0; i < 3; i++) { await page.click('#act'); await still() }
  await check('pads: squeeze')
  for (let i = 0; i < 4; i++) await page.click('#squeeze-lever')
  await check('pads: done')
  await page.click('#stop-job')
  await page.click('#job-chain')
  await check('chain: measure')
  await page.click('#check')
  await check('chain: healthy')
  await page.click('#begin')
  await check('chain: scrub')
  for (let i = 0; i < 6; i++) await page.click('#pedal')
  await check('chain: oils')
  await page.click('#wet')
  for (let i = 0; i < 6; i++) await page.click('#pedal')
  await check('chain: done')
  assert.deepEqual(problems, [])
  return 'no problems on 29 screens'
}

/** Read about a part, take one off, put it back, and run a demo, without a pointer. */
async function keyboard() {
  const page = await open({ viewport: { width: 1100, height: 700 } })
  const at = () => page.evaluate(() => { const a = document.activeElement; return a.id || a.tagName.toLowerCase() })
  const to = async (id) => {
    for (let i = 0; i < 40; i++) {
      if (await at() === id) return
      await page.keyboard.press('Tab')
    }
    assert.fail(`can't reach ${id} with Tab, stuck at ${await at()}`)
  }
  const press = async (id) => { await to(id); await page.keyboard.press('Enter') }
  await page.keyboard.press('Escape')
  assert.equal(await state(page, 'guide'), null, 'Escape closes the guide')

  for (let i = 0; i < 20 && !(await page.evaluate(() => document.activeElement.className === 'stage')); i++) await page.keyboard.press('Tab')
  const az = await page.evaluate(() => window.__bike.cam.az)
  await page.keyboard.press('ArrowRight')
  assert.notEqual(await page.evaluate(() => window.__bike.cam.az), az, 'arrow keys turn the bike')

  await press('workshop')
  await press('find')
  await page.keyboard.type('saddle')
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab')
  for (let i = 0; i < 6 && !(await page.evaluate(() => document.activeElement.textContent === 'Saddle')); i++) await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => document.activeElement.textContent === 'Saddle' && document.activeElement.tagName === 'H2')
  await press('act')
  assert.equal(await state(page, 'fitted'), 38)
  assert.equal(await page.textContent('.unseen'), 'Saddle off.')
  await press('act')
  assert.equal(await state(page, 'fitted'), 39)
  assert.equal(await page.textContent('.unseen'), 'Saddle back on.')
  await press('undo')
  assert.equal(await state(page, 'fitted'), 38)
  await press('rebuild')
  // That button is now disabled, so the focus must not be lost.
  await page.waitForFunction(() => document.activeElement.tagName === 'H2')

  await press('explore')
  await page.keyboard.press('Escape')
  await press('show-brake')
  await page.waitForFunction(() => document.activeElement.textContent === 'How braking works')
  await to('squeeze')
  await page.keyboard.press('End')
  assert.equal(await state(page, 'squeeze'), 1)
  await page.keyboard.press('Escape')
  assert.equal(await state(page, 'show'), null, 'Escape ends the demo')
  await page.waitForFunction(() => document.activeElement !== document.body)

  await press('show-hub')
  await page.waitForFunction(() => document.activeElement.textContent === 'Inside the back hub')
  await to('open')
  await page.keyboard.press('Home')
  assert.equal(await state(page, 'open'), 0)
  await press('look-hub-catches'); await press('pedal')
  assert.equal(await state(page, 'peek'), 'hub-catches')
  await press('end-show')

  // And a whole puncture repair.
  await press('workshop')
  await press('job'); await press('job-front')
  for (let i = 0; i < 4; i++) await press('act')
  await to('search-tube')
  for (let i = 0; i < 360; i++) {
    if ((await page.getAttribute('#search-tube', 'aria-valuetext')).startsWith('Lots')) break
    await page.keyboard.press('ArrowRight')
  }
  await page.waitForSelector('#thorn')
  await press('thorn'); await press('patch')
  await press('act'); await press('act')
  for (let i = 0; i < 5; i++) await press('pump')
  await press('act'); await press('act')
  await page.waitForFunction(() => document.querySelector('h2').textContent === 'Fixed! Ready to ride')
  await press('stop-job')
  await press('job-pads'); await press('job-rear')
  for (const id of ['act', 'act', 'push', 'push', 'push', 'act', 'resin', 'act', 'act', 'act', ...Array(4).fill('squeeze-lever')]) await press(id)
  await page.waitForFunction(() => document.querySelector('h2').textContent === 'Done! Now bed them in')
  await press('stop-job')
  await press('job-chain')
  for (const id of ['check', 'begin', ...Array(6).fill('pedal'), 'dry', ...Array(6).fill('pedal')]) await press(id)
  await page.waitForFunction(() => document.querySelector('h2').textContent === 'Done! Clean and quiet')
  return 'whole session and all three jobs by keyboard'
}

async function sound() {
  const page = await open(devices['iPhone 13'])
  const count = () => page.evaluate(() => window.sounds)
  await page.click('.guide button')
  await page.click('#workshop')
  await page.click('#strip'); await page.click('#rebuild')
  await page.waitForTimeout(500)
  assert.equal(await count(), 0, 'silent until asked')
  await page.click('#sound')
  await page.waitForFunction(() => window.sounds > 0)
  const before = await count()
  await page.click('#undo')
  await page.waitForFunction((n) => window.sounds > n, before)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => window.__bike?.rig.objects.size === 39)
  assert.equal(await state(page, 'sound'), true, 'choice is remembered')
  await page.click('#explore'); await page.click('#show-drive'); await page.click('#pedal')
  await page.waitForFunction(() => window.__bike.rig.motion.speed.wheel > 3)
  const pedalling = await count()
  await page.click('#pedal')
  await page.waitForFunction((n) => window.sounds > n + 5, pedalling)
  return 'off by default, remembered, freehub clicks'
}

const jobs = {
  'audit, phone': () => audit('phone', devices['iPhone 13']),
  'audit, small phone': () => audit('small', devices['iPhone SE']),
  'audit, sideways': () => audit('sideways', devices['iPhone 13 landscape']),
  keyboard, sound,
}
const results = await Promise.allSettled(Object.values(jobs).map((job) => job()))
results.forEach((r, i) => console.log(r.status === 'fulfilled' ? 'ok  ' : 'FAIL', Object.keys(jobs)[i], '-', r.value ?? `${r.reason.message} ${r.reason.stack.match(/access\.mjs:\d+/g)?.join(' ') ?? ''}`))
await browser.close()
process.exit(results.some((r) => r.status === 'rejected') ? 1 : 0)
