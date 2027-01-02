/**
 * Plays the prototype with real touch events on emulated phones, and with a mouse.
 * Usage: npm run e2e [screenshot folder]
 * Playwright must be resolvable (npm i -D playwright, or a global install).
 */
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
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
const out = join(tmpdir(), 'roadbike-e2e')
const shots = process.argv[2] ?? join(out, 'shots')
mkdirSync(shots, { recursive: true })
execSync(`npx vite build --mode e2e --outDir ${out}/dist --emptyOutDir`, { stdio: 'pipe' })

const targets = {
  iphone: devices['iPhone 13'],
  // Two of them with reduced motion on, as some people have it.
  'iphone-small': { ...devices['iPhone SE'], reducedMotion: 'reduce' },
  android: { ...devices['Pixel 7'], reducedMotion: 'reduce' },
  'iphone-landscape': devices['iPhone 13 landscape'],
  laptop: { viewport: { width: 1280, height: 760 } },
}

const browser = await chromium.launch()

async function play(name, device) {
  const { defaultBrowserType: _, ...options } = device
  const context = await browser.newContext(options)
  const page = await context.newPage()
  const errors = []
  const began = Date.now()
  page.setDefaultTimeout(15000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_|Failed to load/.test(m.text())) errors.push(m.text()) })
  await page.goto(`file://${out}/dist/index.html`, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => window.__bike?.rig.objects.size === 39)
  const cdp = await context.newCDPSession(page)
  const touch = !!options.hasTouch

  const send = async (type, points) => {
    if (touch) {
      await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, id) => ({ x: p.x, y: p.y, id })) })
    } else if (type === 'touchStart') { await page.mouse.move(points[0].x, points[0].y); await page.mouse.down() }
    else if (type === 'touchMove') await page.mouse.move(points[0].x, points[0].y)
    else await page.mouse.up()
  }
  /** Screen point of a part, offset in the part's own axes. */
  const off = (p, dx, dy) => ({ x: p.x + dx, y: p.y + dy })
  const at = (id, local = [0, 0, 0]) => page.evaluate(([id, l]) => {
    const { rig, g } = window.__bike
    const b = rig.body(id)
    const s = g.toScreen(b.pos.clone().set(...l).applyQuaternion(b.quat).add(b.pos))
    const r = document.querySelector('canvas').getBoundingClientRect()
    return { x: s.x + r.left, y: s.y + r.top }
  }, [id, local])
  const mountAt = (id) => page.evaluate((id) => {
    const { rig, g } = window.__bike
    const s = g.toScreen(rig.mountPose(id).pos)
    const r = document.querySelector('canvas').getBoundingClientRect()
    return { x: s.x + r.left, y: s.y + r.top }
  }, id)
  const still = () => page.waitForFunction(() => !window.__bike.rig.busy && !window.__bike.cam.busy, null, { timeout: 15000 })
  const on = (id) => page.evaluate((id) => window.__bike.store.getState().fitted.has(id), id)
  const view = () => page.evaluate(() => { const c = window.__bike.cam; return { az: c.az, el: c.el, zoom: 1 / c.dist } })
  const message = () => page.evaluate(() => window.__bike.store.getState().message?.text ?? null)
  const shot = (label) => page.screenshot({ path: join(shots, `${name}-${label}.png`), scale: 'css' })
  const drag = async (from, to, { hold = false, steps = 6 } = {}) => {
    await send('touchStart', [from])
    for (let i = 1; i <= steps; i++) {
      const k = i / steps
      await send('touchMove', [{ x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k }])
      await page.waitForTimeout(25)
    }
    if (!hold) { await send('touchEnd', []); await still() }
  }
  const away = touch ? 90 : 170
  const rim = [0.19, 0.258, 0] // on the tyre, which should pull the whole wheel

  try {
  await still()
  await shot('1-start')

  // --- First-visit guide, done by hand ---
  const step = () => page.evaluate(() => window.__bike.store.getState().guide?.step ?? null)
  const stage = await page.locator('canvas').boundingBox()
  const open = { x: stage.x + stage.width * 0.5, y: stage.y + stage.height * 0.3 }
  await drag(open, off(open, 60, 0))
  assert.equal(await step(), 'tap', `${name}: guide after turning`)
  const t0 = await at('front-tyre', rim)
  await send('touchStart', [t0]); await send('touchEnd', [])
  await page.waitForFunction(() => window.__bike.store.getState().guide?.step === 'tapped')
  await page.click('.guide .next'); await still()
  await shot('0-guide')
  const p0 = await at('right-pedal', [0, 0, 0.05])
  await drag(p0, off(p0, 0, -away))
  assert.equal(await step(), 'refit', `${name}: guide after pulling`)
  const p1 = await at('right-pedal', [0, 0, 0.05]), p2 = await at('right-pedal'), p3 = await mountAt('right-pedal')
  await drag(p1, off(p3, p1.x - p2.x, p1.y - p2.y), { steps: 10 })
  assert.equal(await step(), 'end', `${name}: guide after refitting`)
  await page.click('.guide .next')
  assert.equal(await step(), null)
  await page.click('#explore'); await still()
  await page.click('#view'); await still()

  // --- Explore ---
  assert.ok((await page.locator('canvas').boundingBox()).height > 150, `${name}: picture too small`)
  const title = (text) => page.waitForFunction((t) => document.querySelector('h2').textContent === t, text, { timeout: 5000 })
  const tap = async (p) => { await send('touchStart', [p]); await send('touchEnd', []) }
  await tap(await at('front-tyre', rim))
  await title('Front tyre')
  const s0 = await at('saddle', [0, 0.035, 0])
  await tap(s0)
  await title('Saddle')
  const turned = await view()
  await drag(s0, off(s0, 60, 0))
  assert.ok(await on('saddle') && (await view()).az !== turned.az, `${name}: explore should turn the bike, not move parts`)
  await page.click('#find')
  await page.fill('#search', 'tire')
  assert.equal(await page.locator('.results button').count(), 2, `${name}: search`)
  await page.fill('#search', '')
  await page.getByRole('button', { name: 'Cassette', exact: true }).click()
  await title('Cassette'); await still()
  await shot('0-card')
  await page.click('#scope')
  await page.fill('#spread', '100'); await still()
  await shot('0-spread')
  await page.fill('#spread', '0')

  // --- See it working ---
  const motion = () => page.evaluate(() => {
    const { angle, speed, cage, squeeze, active } = window.__bike.rig.motion
    return { angle: { ...angle }, speed: { ...speed }, cage, squeeze, active }
  })
  const until = (test) => page.waitForFunction(`(({ motion: m }) => ${test})(window.__bike.rig)`, null, { timeout: 15000 })
  const inside = async (ids) => {
    const box = await page.locator('canvas').boundingBox()
    for (const id of ids) {
      const p = await at(id)
      assert.ok(p.x > box.x && p.x < box.x + box.width && p.y > box.y && p.y < box.y + box.height, `${name}: ${id} out of view`)
    }
  }
  const camera = () => page.waitForFunction(() => !window.__bike.cam.busy)
  const calm = !!options.reducedMotion
  await page.click('#done')
  await page.click('#show-drive')
  assert.equal(await page.evaluate(() => window.__bike.store.getState().pedalling), !calm, `${name}: should start moving unless motion is reduced`)
  if (calm) await page.click('#pedal')
  await until('m.angle.wheel > 1')
  await camera()
  await inside(['rear-wheel', 'chainrings'])
  await shot('a-drive')
  await tap(await at('cassette'))
  await page.waitForTimeout(100)
  assert.equal(await page.evaluate(() => window.__bike.store.getState().show), 'drive', `${name}: a tap ended the demo`)
  await page.click('#pedal')
  await until('m.speed.crank === 0 && m.speed.wheel > 0')
  await page.click('#end-show'); await still()
  assert.equal((await motion()).active, false)

  await page.click('#show-gears')
  for (let i = 0; i < 3; i++) await page.click('#easier')
  await page.click('#small')
  await until('m.cog === 8 && m.ring === 0')
  assert.ok((await motion()).cage < -0.3, `${name}: derailleur arm should swing back`)
  await camera()
  await inside(['cassette', 'chainrings'])
  await shot('b-gears')
  await page.click('#end-show'); await still()

  const labels = async (count) => {
    const found = await page.evaluate(() => {
      const box = (o) => { const { left, right, top, bottom } = o.getBoundingClientRect(); return { left, right, top, bottom } }
      return {
        names: [...document.querySelectorAll('.labels span')].map(box), dots: [...document.querySelectorAll('.labels circle')].map(box),
        buttons: [...document.querySelectorAll('.view button, .modes')].map(box), stage: box(document.querySelector('.stage')),
      }
    })
    const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
    assert.equal(found.names.length, count, `${name}: labels`)
    found.names.forEach((a, i) => {
      assert.ok(!found.names.slice(i + 1).some((b) => hit(a, b)) && !found.buttons.some((b) => hit(a, b)), `${name}: label ${i} is covered`)
    })
    for (const d of [...found.names, ...found.dots]) {
      assert.ok(d.left >= found.stage.left && d.right <= found.stage.right && d.top >= found.stage.top && d.bottom <= found.stage.bottom, `${name}: label off the picture`)
    }
  }
  await page.click('#show-brake')
  await page.click('#spin'); await camera()
  await until('m.speed.front > 1')
  await inside(['front-pads'])
  await labels(6)
  // A real finger on the slider, all the way to the right.
  const slider = await page.locator('#squeeze').boundingBox()
  const y = slider.y + slider.height / 2
  await send('touchStart', [{ x: slider.x + 9, y }])
  for (const k of [0.2, 0.5, 0.8, 1]) { await send('touchMove', [{ x: slider.x + 9 + (slider.width - 18) * k, y }]); await page.waitForTimeout(30) }
  await send('touchEnd', [])
  await until('m.squeeze > 0.9 && m.speed.front === 0')
  await shot('c-brake')
  await page.click('#look-all'); await camera()
  await inside(['left-lever', 'front-pads'])
  await labels(4)
  await shot('d-brake-all')
  await page.click('#end-show'); await still()

  // --- See inside ---
  for (const [cut, views] of Object.entries({
    headset: { 'headset-top': 6, 'headset-bottom': 4, 'headset-both': 5 }, bracket: { 'bracket-both': 4, 'bracket-close': 5 }, hub: { 'hub-both': 6, 'hub-catches': 4 },
  })) {
    await page.click(`#show-${cut}`)
    await until('m.open === 1')
    for (const [view, count] of Object.entries(views)) { await page.click(`#look-${view}`); await camera(); await labels(count); await shot(`e-${view}`) }
    if (cut !== 'hub') { await page.click('#end-show'); await still() }
  }
  // A finger on the picture turns it, and the slider closes the cut.
  const unturned = await view(), hub = await at('rear-wheel')
  await drag(hub, off(hub, -50, 0), { hold: true }); await send('touchEnd', [])
  assert.ok((await view()).az !== unturned.az, `${name}: a cutaway should turn`)
  await page.click('#look-hub-both')
  await page.fill('#open', '0')
  await until('m.open === 0')
  await page.click('#end-show'); await still()
  // Straight there from a part.
  await page.click('#find')
  await page.getByRole('button', { name: 'Freehub', exact: true }).click()
  await page.click('#inside')
  assert.equal(await page.evaluate(() => window.__bike.store.getState().peek), 'hub-catches')
  // Leaving for the workshop ends the demo and puts everything back.
  await page.click('#workshop'); await still()
  assert.equal((await motion()).active, false)
  assert.equal(await page.evaluate(() => window.__bike.store.getState().fitted.size), 39)
  await page.click('#explore'); await still()

  // --- Workshop ---
  await page.click('#workshop'); await still()
  await page.click('#view'); await still()
  const box = await page.locator('canvas').boundingBox()

  // The page itself must not scroll sideways, and controls must be finger sized.
  const layout = await page.evaluate(() => ({
    wide: document.documentElement.scrollWidth - innerWidth,
    clash: (() => {
      const r = [...document.querySelectorAll('.foot button')].map((b) => b.getBoundingClientRect())
      const edge = document.querySelector('.panel').getBoundingClientRect().right
      return r.some((a, i) => a.right > edge || r.slice(i + 1).some((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom))
    })(),
    spill: [...document.querySelectorAll('header button, .main')].some((b) => b.scrollWidth > b.clientWidth),
    small: [...document.querySelectorAll('button')].filter((b) => b.getBoundingClientRect().height < 44).length,
    footBottom: document.querySelector('.panel').getBoundingClientRect().bottom - innerHeight,
  }))
  assert.ok(layout.wide <= 0, `${name}: page scrolls sideways`)
  assert.ok(!layout.clash, `${name}: buttons overlap`)
  assert.ok(!layout.spill, `${name}: text spills out of a button`)
  assert.equal(layout.small, 0, `${name}: button under 44px`)
  assert.ok(layout.footBottom <= 0, `${name}: controls cut off by ${layout.footBottom}px`)

  // Every part starts inside the picture.
  for (const id of await page.evaluate(() => [...window.__bike.rig.objects.keys()])) {
    const p = await at(id)
    assert.ok(p.x > box.x && p.x < box.x + box.width && p.y > box.y && p.y < box.y + box.height, `${name}: ${id} out of view`)
  }

  // Empty space rotates.
  const before = await view()
  const empty = { x: box.x + box.width * 0.07, y: box.y + box.height * 0.72 }
  await drag(empty, off(empty, 50, 0))
  assert.notEqual((await view()).az, before.az, `${name}: did not rotate`)
  await page.click('#view'); await still()
  const wide = await view()

  // Two fingers zoom, even when one of them is on a part.
  if (touch) {
    const a = await at('front-wheel', rim)
    const b = off(a, -60, 10)
    await send('touchStart', [a])
    await send('touchMove', [off(a, 2, 0)])
    await send('touchStart', [a, b])
    for (let i = 1; i <= 5; i++) await send('touchMove', [off(a, i * 6, 0), off(b, -i * 6, 0)])
    await send('touchEnd', [])
    await still()
    assert.ok((await view()).zoom > wide.zoom * 1.3, `${name}: pinch did not zoom`)
    assert.ok(await on('front-wheel'), `${name}: pinch moved a part`)
    await page.click('#view'); await still()
  }

  // A tap selects without moving anything.
  const saddle = await at('saddle', [0, 0.035, 0])
  await send('touchStart', [saddle]); await send('touchEnd', [])
  await page.waitForFunction(() => document.querySelector('h2').textContent === 'Saddle')
  assert.ok(await on('saddle'))

  // A blocked part refuses and says why.
  const wheel = await at('front-wheel', rim)
  await drag(wheel, off(wheel, 0, away), { hold: true })
  assert.equal(await message(), 'Take the front thru-axle off first.')
  await page.waitForTimeout(120)
  await shot('2-blocked')
  await send('touchEnd', []); await still()
  assert.ok(await on('front-wheel'))

  // A short pull springs back.
  const axle = await at('front-axle')
  await drag(axle, off(axle, 20, 0))
  assert.ok(await on('front-axle'), `${name}: short pull removed the axle`)

  // A second finger during a pull cancels it.
  if (touch) {
    await drag(axle, off(axle, 70, 10), { hold: true })
    await send('touchStart', [off(axle, 70, 10), off(axle, -60, -10)])
    await send('touchEnd', []); await still()
    assert.ok(await on('front-axle'), `${name}: second finger did not cancel`)
    await page.click('#view'); await still()
    // So does the phone interrupting the touch.
    await drag(axle, off(axle, 70, 10), { hold: true })
    await send('touchCancel', []); await still()
    assert.ok(await on('front-axle'), `${name}: interrupted touch removed the axle`)
  }

  // Axle, then wheel, then fork.
  await drag(await at('front-axle'), off(axle, away, 20), { hold: true })
  await page.waitForTimeout(500)
  await shot('3-pulling')
  await send('touchEnd', []); await still()
  assert.ok(!(await on('front-axle')), `${name}: axle still on`)
  const w2 = await at('front-wheel', rim)
  await drag(w2, off(w2, 10, away))
  assert.ok(!(await on('front-wheel')), `${name}: wheel still on`)
  const legAt = [0.077, -0.177, 0.05]
  const cap = await at('top-cap')
  await drag(cap, off(cap, 0, -60))
  assert.ok(!(await on('top-cap')), `${name}: top cap still on`)
  const stem = await at('stem', [0.03, 0.006, 0])
  await drag(stem, off(stem, 0, -60))
  assert.ok(!(await on('stem')) && (await on('handlebar')), `${name}: stem should bring the handlebar`)
  const leg = await at('fork', legAt)
  await drag(leg, off(leg, 0, away))
  assert.ok(!(await on('fork')), `${name}: fork still on`)

  // The wheel can't go back until the fork does.
  const loose = await at('front-wheel', [0.3, 0, 0])
  await drag(loose, off(loose, 0, -40), { hold: true })
  assert.equal(await message(), 'Put the fork back first.')
  await send('touchEnd', []); await still()

  // The saddle rides along with the seatpost, and comes off it on the floor.
  const post = await at('seatpost', [-0.03, 0.1, 0])
  await drag(post, off(post, 10, -away))
  assert.ok(!(await on('seatpost')) && (await on('saddle')), `${name}: seatpost`)
  const s2 = await at('saddle', [0, 0.035, 0])
  await drag(s2, off(s2, -away * 0.7, 0))
  assert.ok(!(await on('saddle')), `${name}: saddle still on the post`)

  const ra = await at('rear-axle')
  await drag(ra, off(ra, -away * 0.8, 10))
  const rw = await at('rear-wheel', [-0.17, 0.27, 0])
  await drag(rw, off(rw, 0, away))
  assert.ok(!(await on('rear-axle')) && !(await on('rear-wheel')), `${name}: rear end`)
  const foot = await at('right-pedal', [0, 0, 0.05])
  await drag(foot, off(foot, 0, away))
  assert.ok(!(await on('right-pedal')), `${name}: pedal still on`)
  await shot('4-stripped')

  // Put the fork back by hand: the ghost shows, and it snaps in.
  const grab = await at('fork', legAt)
  const pivot = await at('fork')
  const goal = await mountAt('fork')
  await drag(grab, off(goal, grab.x - pivot.x, grab.y - pivot.y), { hold: true, steps: 10 })
  await page.waitForTimeout(150)
  await shot('5-refit')
  await send('touchEnd', []); await still()
  assert.ok(await on('fork'), `${name}: fork did not snap in`)

  // And the rest with the buttons.
  await page.click('#strip'); await still()
  assert.equal(await page.evaluate(() => window.__bike.store.getState().fitted.size), 1)
  await shot('6-everything')
  for (const id of await page.evaluate(() => [...window.__bike.rig.objects.keys()])) {
    const p = await at(id)
    assert.ok(p.x > box.x && p.x < box.x + box.width && p.y > box.y && p.y < box.y + box.height, `${name}: loose ${id} out of view`)
  }
  await page.getByRole('button', { name: 'Cassette lockring' }).click(); await still()
  await shot('7-find')
  await page.click('#act')
  assert.equal(await message(), 'Put the cassette back first.')
  // Undo brings the whole strip back at once. Then strip again and reload the page.
  await page.click('#undo'); await still()
  assert.ok(await on('chain') && !(await on('saddle')), `${name}: undo`)
  await page.click('#hint'); await still()
  await shot('8-hint')
  assert.match(await message(), /^Next, (take|put) the .*\.$/)
  const before2 = await page.evaluate(() => [...window.__bike.store.getState().fitted].sort().join())
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => window.__bike?.rig.objects.size === 39)
  await still()
  assert.equal(await page.evaluate(() => [...window.__bike.store.getState().fitted].sort().join()), before2, `${name}: progress lost on reload`)
  assert.equal(await step(), null, `${name}: guide came back`)
  assert.ok(await page.evaluate(() => window.__bike.rig.body('saddle').mode === 'free' && window.__bike.store.getState().mode === 'workshop'))
  await shot('9-reloaded')
  await page.click('#rebuild'); await still()
  assert.equal(await page.evaluate(() => window.__bike.store.getState().fitted.size), 39)
  const drift = await page.evaluate(() => Math.max(...[...window.__bike.rig.bodies].map(([id, b]) => b.pos.distanceTo(window.__bike.rig.mountPose(id).pos))))
  assert.ok(drift < 1e-6, `${name}: a part is out of place`)
  await page.click('#find')
  await page.getByRole('button', { name: 'Rear wheel', exact: true }).click()
  await page.click('#act')
  assert.equal(await message(), 'Take the rear thru-axle off first.')

  // --- Fixing a puncture, by hand ---
  await page.click('#rebuild', { timeout: 1000 }).catch(() => {})
  await still()
  await page.click('#workshop')
  await page.evaluate(() => window.__bike.store.getState().select(null))
  await page.click('#job'); await page.click('#job-front'); await still()
  const heading = (text) => page.waitForFunction((t) => document.querySelector('h2').textContent === t, text)
  await heading('Undo the axle')
  const pull = await at('front-axle')
  await drag(pull, off(pull, away, 20))
  await heading('Take the wheel out')
  for (const next of ['Take the tyre off', 'Pull the tube out', 'Find the hole']) { await page.click('#act'); await heading(next) }
  await still()
  // Closing the page half way through loses nothing.
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => window.__bike?.rig.objects.size === 39)
  await heading('Find the hole'); await still()
  const job = () => page.evaluate(() => window.__bike.store.getState().job)
  const spot = (part, angle, r = 0.3195) => page.evaluate(([part, angle, r]) => {
    const { rig, g } = window.__bike
    const b = rig.body(part), a = (angle * Math.PI) / 180
    const s = g.toScreen(b.pos.clone().set(r * Math.cos(a), r * Math.sin(a), 0).applyQuaternion(b.quat).add(b.pos))
    const c = document.querySelector('canvas').getBoundingClientRect()
    return { x: s.x + c.left, y: s.y + c.top }
  }, [part, angle, r])
  const { hole } = await job()
  await send('touchStart', [await spot('front-tube', 8)])
  for (let a = 20; a < hole; a += 12) await send('touchMove', [await spot('front-tube', a)])
  assert.equal((await job()).found, false, `${name}: found without looking`)
  await send('touchMove', [await spot('front-tube', hole)])
  await page.waitForTimeout(200)
  await shot('e-bubbles')
  await heading('Find what did it')
  await send('touchEnd', []); await still()
  await shot('f-thorn')
  // Either end of the thorn will do.
  for (const end of [0.33, 0.352]) {
    await page.evaluate(() => window.__bike.store.getState().repair({ thornOut: false }))
    await still()
    await tap(await spot('front-tyre', hole, end))
    await heading('Mend the tube')
    await page.waitForTimeout(100)
    if (end < 0.34) { await page.evaluate(() => window.__bike.store.getState().repair({ thornOut: false })); await page.waitForTimeout(900); await still() }
  }
  await page.waitForTimeout(800); await still()
  await page.click('#patch')
  await heading('Put the tube back')
  await page.waitForTimeout(600); await shot('g-patch')
  await page.waitForTimeout(900); await still()
  await page.click('#act'); await heading('Put the tyre back'); await still()
  await page.click('#act'); await heading('Pump it up'); await still()
  await shot('h-pump')
  for (let i = 0; i < 5; i++) await page.click('#pump')
  await heading('Put the wheel back'); await still()
  await page.click('#act'); await heading('Put the axle back'); await still()
  await page.click('#act'); await heading('Fixed! Ready to ride'); await still()
  assert.equal(await page.evaluate(() => window.__bike.store.getState().fitted.size), 39)
  const fit = await page.evaluate(() => document.querySelector('.panel').getBoundingClientRect().bottom - innerHeight)
  assert.ok(fit <= 0, `${name}: job panel cut off`)
  await page.click('#stop-job')
  await heading('Pull the bike apart')

  // --- New brake pads, by hand: front on some screens, back on the others ---
  {
  const side = name.startsWith('iphone') ? 'front' : 'rear'
  await page.click('#job-pads'); await page.click(`#job-${side}`); await still()
  for (const next of ['Take the wheel out', 'Push the pistons back']) { await page.click('#act'); await heading(next); await still() }
  const before = await view()
  const caliper = await at(`${side}-caliper`, [0, 0, 0.012])
  await drag(caliper, off(caliper, 60, 0))
  assert.ok(await on(`${side}-pads`) && (await view()).az !== before.az, `${name}: dragging here should only turn the view`)
  await page.click('#view'); await still()
  await tap(await at(`${side}-caliper`, [0, 0, 0.012]))
  assert.equal((await job()).pushed, 1, `${name}: tapping the caliper should push`)
  await shot('i-push')
  await page.click('#push'); await page.click('#push')
  await heading('Take the old pads out')
  await page.waitForTimeout(1000); await still()
  const pad = await page.evaluate((id) => {
    const { rig, g } = window.__bike
    const b = rig.bounds(id), c = document.querySelector('canvas').getBoundingClientRect()
    const s = g.toScreen(b.getCenter(b.min.clone()))
    return { x: s.x + c.left, y: s.y + c.top }
  }, `${side}-pads`)
  await drag(pad, off(pad, 20, -away))
  await heading('Old pads and new')
  await still(); await shot('j-compare')
  await page.click('#resin'); await heading('Put the new pads in')
  await page.waitForTimeout(1200); await still()
  for (const next of ['Put the wheel back', 'Put the axle back', 'Squeeze until it’s firm']) { await page.click('#act'); await heading(next); await still() }
  await tap(await at(side === 'front' ? 'left-lever' : 'right-lever', [0.03, 0.016, 0]))
  assert.equal((await job()).firm, 1, `${name}: tapping the lever should squeeze it`)
  for (let i = 0; i < 3; i++) await page.click('#squeeze-lever')
  await heading('Done! Now bed them in')
  await page.waitForTimeout(1000); await still()
  // Nothing is left out of place, or hidden.
  const rest = await page.evaluate(() => [...window.__bike.rig.pieces].filter(([k, o]) => /pads|caliper|blade/.test(k) && o.matrix.elements.some((v, i) => Math.abs(v - (i % 5 ? 0 : 1)) > 1e-6)).map(([k]) => k))
  assert.deepEqual(rest, [], `${name}: pieces left out of place`)
  assert.equal(await page.evaluate(() => window.__bike.store.getState().fitted.size), 39)
  await page.click('#stop-job')
  }

  // --- Cleaning the chain: the pedals are dragged round backwards ---
  await page.click('#job-chain'); await still()
  await tap(await at('chain', [-0.15, name === 'laptop' ? -0.11 : -0.08, 0.045]))
  await heading('It’s good to clean')
  await page.click('#begin'); await still(); await shot('k-scrub')
  const middle = await at('right-crank', [0, 0, 0.07])
  const reach = touch ? 55 : 110
  /** Once round for every 1. More than 0 is backwards, which is anticlockwise from this side. */
  const turn = async (times, from = 0.4) => {
    const spot = (k) => off(middle, Math.cos(from + k * Math.PI * 2) * reach, -Math.sin(from + k * Math.PI * 2) * reach)
    await send('touchStart', [spot(0)])
    const steps = Math.ceil(Math.abs(times) * 20)
    for (let i = 1; i <= steps; i++) { await send('touchMove', [spot((times * i) / steps)]); await page.waitForTimeout(12) }
    await send('touchEnd', [])
    await still()
  }
  const facing = await view()
  await turn(-0.4)
  assert.equal((await job()).scrubbed, 0, `${name}: pedalling forwards should not clean`)
  assert.equal(await message(), 'Turn the pedals backwards.')
  await turn(1)
  assert.equal(await message(), null, `${name}: still told off after turning the right way`)
  const { scrubbed } = await job()
  assert.ok(Math.abs(scrubbed - 52 / 108) < 0.04, `${name}: one turn cleaned ${scrubbed}`)
  assert.equal((await view()).az, facing.az, `${name}: the view should stay put`)
  await shot('l-half')
  // Carrying on past the end stops there, rather than starting the next step.
  await turn(1.4)
  await heading('Wipe it dry')
  assert.equal((await job()).wiped, 0, `${name}: one drag ran into the next step`)
  for (let i = 0; i < 3; i++) await page.click('#pedal')
  await heading('Pick an oil')
  // A faded part can't be pulled off here.
  const seat = await at('rear-wheel', [0.1, 0.2, 0])
  await drag(seat, off(seat, 10, 90))
  assert.ok(await on('rear-wheel'), `${name}: the wheel came off while cleaning`)
  await page.click('#dry'); await heading('Oil every link')
  for (let i = 0; i < 3; i++) await page.click('#pedal')
  await heading('Wipe off the extra')
  await page.waitForTimeout(1000); await still()
  await turn(2.2)
  await heading('Done! Clean and quiet')
  await page.waitForTimeout(1400); await still()
  assert.equal(await page.evaluate(() => window.__bike.rig.motion.active), false, `${name}: the pedals did not come to rest`)
  const crank = await page.evaluate(() => window.__bike.rig.objects.get('right-crank').quaternion.toArray())
  assert.ok(Math.abs(crank[2]) < 1e-6, `${name}: the crank is not back in place`)
  await page.click('#stop-job')
  await heading('Pull the bike apart')

  assert.deepEqual(errors, [], `${name}: console errors`)
  } catch (e) { await shot('FAILED').catch(() => {}); throw e }
  await context.close()
  return `${Math.round((Date.now() - began) / 1000)}s`
}

const only = process.env.ONLY?.split(',')
const names = Object.keys(targets).filter((n) => !only || only.includes(n))
const results = await Promise.allSettled(names.map((n) => play(n, targets[n])))
results.forEach((r, i) => console.log(r.status === 'fulfilled' ? 'ok  ' : 'FAIL', names[i], r.reason?.message?.split('\n').slice(0, 4).join(' | ') ?? r.value, r.reason?.stack?.match(/touch\.mjs:\d+/)?.[0] ?? ''))
await browser.close()
process.exit(results.some((r) => r.status === 'rejected') ? 1 : 0)
