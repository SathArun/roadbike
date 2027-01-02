/** Bugs that were found once and must not come back. Run with `npm run regress`. */
import { execSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const require = createRequire(import.meta.url)
const load = () => {
  try { return require('playwright') } catch {
    return require(join(execSync('npm root -g').toString().trim(), 'playwright'))
  }
}
const { chromium } = load()
const out = mkdtempSync(join(tmpdir(), 'bike-'))
execSync(`npx vite build --mode e2e --outDir ${out} --emptyOutDir`, { stdio: 'pipe' })
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })

/** The app, opened from a save. Nothing glides about unless `motion` is on. */
async function open(save = {}, motion = false) {
  const context = await browser.newContext({ viewport: { width: 900, height: 700 }, reducedMotion: motion ? 'no-preference' : 'reduce' })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  await page.addInitScript((s) => {
    localStorage.setItem('roadbike', JSON.stringify({ v: 1, off: [], mode: 'workshop', guided: true, sound: false, job: null, ...s }))
    const set = AudioParam.prototype.setTargetAtTime
    AudioParam.prototype.setTargetAtTime = function (v, ...rest) { window.steady = v; return set.call(this, v, ...rest) }
  }, save)
  await page.goto(`file://${out}/index.html`, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => window.__bike?.rig.objects.size === 39)
  await page.waitForTimeout(300)
  return page
}
const still = (page) => page.waitForFunction(() => !window.__bike.rig.busy && !window.__bike.cam.busy)
const state = (page, key) => page.evaluate((k) => window.__bike.store.getState()[k], key)
const farBack = (page) => page.evaluate(() => window.__bike.cam.dist > 2.5)
async function toTube(page) {
  await page.click('#job')
  await page.click('#job-front')
  for (let i = 0; i < 4; i++) { await page.click('#act'); await still(page) }
}

const checks = {
  async 'a half-clean chain opens as it was left, and Explore sets it back'() {
    const page = await open({ job: { kind: 'chain', side: 'rear', checked: true, begun: true, scrubbed: 0.5, wiped: 0, oiled: 0, buffed: 0, oil: null } })
    await still(page); await page.waitForTimeout(200)
    const look = () => page.evaluate(() => { const { motion, objects } = window.__bike.rig; return [motion.winding, motion.active, Math.abs(objects.get('right-crank').quaternion.z) > 0.01] })
    const before = await look()
    await page.click('#explore'); await still(page); await page.waitForTimeout(200)
    const away = await look()
    await page.click('#workshop'); await still(page); await page.waitForTimeout(200)
    const after = await look()
    const good = before.join() === 'true,true,true' && away.join() === 'false,false,false' && after.join() === before.join()
    if (!good) console.log({ before, away, after })
    return good
  },
  async 'a part left off is put back before the chain is cleaned'() {
    const page = await open({ off: ['chain'], job: { kind: 'chain', side: 'rear', checked: true, begun: true, scrubbed: 0.5, wiped: 0, oiled: 0, buffed: 0, oil: null } })
    const idle = await page.evaluate(() => !window.__bike.rig.motion.active)
    await page.click('#act'); await still(page); await page.waitForTimeout(200)
    return idle && await page.locator('#pedal').isVisible() && page.evaluate(() => window.__bike.rig.motion.winding)
  },
  async 'finishing by hand, one part at a time, is congratulated'() {
    const page = await open()
    for (const on of [false, true]) for (const id of ['saddle', 'right-pedal']) {
      await page.evaluate(([id, on]) => window.__bike.store.getState().setFitted(id, on), [id, on])
    }
    return /39/.test((await state(page, 'message'))?.text)
  },
  async 'one part off and back on is not'() {
    const page = await open()
    for (const on of [false, true]) await page.evaluate((on) => window.__bike.store.getState().setFitted('saddle', on), on)
    return (await state(page, 'message')) === null
  },
  async 'Hint works after reopening with everything off'() {
    const first = await open()
    const off = await first.evaluate(() => Object.keys(window.__bike.parts).filter((id) => id !== 'frame'))
    const page = await open({ off })
    await page.click('#hint')
    return (await state(page, 'hinted')) !== null
  },
  async 'the guide closes a demo'() {
    const page = await open({ mode: 'explore' })
    await page.click('#show-drive')
    await page.click('#guide')
    return (await state(page, 'show')) === null
  },
  async 'a cutaway opened in the workshop’s place leaves no part hidden or turned'() {
    const page = await open({ mode: 'explore' })
    await page.click('#show-headset')
    await page.click('#pedal')
    await page.waitForFunction(() => Math.abs(window.__bike.rig.motion.steer) > 0.3)
    await page.click('#workshop')
    await still(page)
    return page.evaluate(() => {
      const { rig } = window.__bike
      const q = rig.shown.get('fork').quat
      return !rig.motion.active && Math.abs(q.w) > 0.9999 && ['upper-bearing', 'top-cap', 'bottom-bracket'].every((id) => {
        let seen = 1
        rig.objects.get(id).traverse((o) => { if (o.material) seen = Math.min(seen, o.visible ? o.material.opacity : 0) })
        return seen === 1
      })
    })
  },
  async 'the guide can’t end a repair'() {
    const page = await open()
    await page.click('#job')
    await page.click('#job-front')
    return (await page.locator('#guide').count()) === 0
  },
  async 'finding a part from a demo ends on that part'() {
    const page = await open({ mode: 'explore' })
    await page.click('#show-brake')
    await still(page)
    await page.click('#find')
    await page.getByRole('button', { name: 'Saddle', exact: true }).click()
    await page.waitForTimeout(400)
    return page.evaluate(() => {
      const { cam, rig } = window.__bike
      return cam.target.distanceTo(rig.bounds('saddle').getCenter(cam.target.clone())) < 0.05
    })
  },
  async 'the seatpost needs its clamp'() {
    const page = await open({ off: ['seatpost', 'seat-clamp'] })
    await page.click('.chips button:has-text("Seatpost")')
    await page.click('#act')
    return (await state(page, 'message')).text === 'Put the seat clamp back first.'
  },
  async 'leaving the workshop silences the leak'() {
    const page = await open()
    await page.click('#sound')
    await toTube(page)
    await page.evaluate(() => { const s = window.__bike.store.getState(); s.repair({ search: s.job.hole - 14 }) })
    await page.waitForTimeout(400)
    const hissing = await page.evaluate(() => window.steady > 0)
    await page.click('#explore')
    await page.waitForTimeout(700)
    return hissing && await page.evaluate(() => window.steady === 0)
  },
  async 'stopping a repair just after patching steps back'() {
    const page = await open()
    await toTube(page)
    await page.evaluate(() => window.__bike.store.getState().repair({ found: true, thornOut: true }))
    await page.waitForTimeout(1200)
    await page.click('#patch')
    await page.click('#stop-job')
    await page.waitForTimeout(1800)
    return farBack(page)
  },
  async 'a change of mind while the clamp is shown steps back'() {
    const page = await open({}, true)
    await page.evaluate(() => window.__bike.store.getState().select('seatpost'))
    await page.click('#act')
    await page.waitForTimeout(500)
    await page.click('#act')
    await page.waitForTimeout(2500)
    return farBack(page)
  },
  async 'lowered picture quality survives using the app'() {
    const page = await open({ mode: 'explore' })
    const width = () => page.evaluate(() => document.querySelector('canvas').width)
    const full = await width()
    await page.evaluate(() => window.__bike.setDpr(0.3))
    await page.waitForTimeout(200)
    const low = await width()
    await page.evaluate(() => window.__bike.store.getState().select('saddle'))
    await page.waitForTimeout(300)
    return low < full && (await width()) === low
  },
}

const results = await Promise.all(Object.entries(checks).map(async ([name, check]) => {
  try { return [name, await check(), ''] } catch (e) { return [name, false, e.message.split('\n')[0]] }
}))
for (const [name, ok, why] of results) console.log(ok ? 'ok  ' : 'FAIL', name, why)
await browser.close()
process.exit(results.every(([, ok]) => ok) ? 0 : 1)
