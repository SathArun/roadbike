import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { BB, FRONT_AXLE, LIFT, REAR_AXLE, SEAT_UP } from '../geometry'
import { PARTS, PART_IDS, type PartId } from '../parts'
import { bubbling, isWinding, leverFor, stage, wound, type JobKind, type Side } from '../job'
import { stripOrder } from '../rules'
import { useBike } from '../store'
import { CameraRig } from './camera'
import { Gestures } from './gestures'
import { liveChain, quickLinkAt, toolAt } from './chain'
import { hoses, model, slackChain } from './models'
import { BITE, LIT, REPLACED, isCut, type CutView } from './motion'
import { NEW_PADS, Repair, spotOnFloor } from './repair'
import { Quality, levelsFor } from './quality'
import { play, rub } from '../sound'
import { placeLabels } from './labels'
import { labelSet } from '../ui/Labels'
import { Rig } from './rig'
import { Sections, TEETH, onCut } from './section'
import { COLOURS, type Solid } from './shapes'

/** One rig for the page. Buttons in the panel move parts through it too. */
export const rig = new Rig()
rig.restore(useBike.getState().fitted, useBike.getState().mode === 'explore')
rig.heard = play
const repair = new Repair()
const jobStage = () => { const { job, fitted } = useBike.getState(); return job && stage(job, fitted) }
let gestures: Gestures | null = null
let cam: CameraRig | null = null
let wake = () => {}
/** The view has moved in on a fastening, and has yet to move back. */
let closeIn = false

const corners = (b: THREE.Box3) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new THREE.Vector3(
  i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z,
))
const finalCorners = (id: PartId) => corners(rig.finalBounds(id, useBike.getState().fitted))
/** Every part, and the foot of the stand. The view widens as parts reach the floor. */
const everything = () => {
  const { mode, fitted, guide } = useBike.getState()
  // The stand fits between the corner buttons. Parts on the floor would be under them,
  // and the guide is wide enough to cover both.
  if (cam) cam.bottom = guide ? 136 : mode === 'workshop' && fitted.size < PART_IDS.length ? 60 : 26
  return [...PART_IDS.flatMap(finalCorners), new THREE.Vector3(0, 0, 0.15)]
}

export const actions = {
  remove(id: PartId) {
    gestures?.cancelAll()
    useBike.getState().setFitted(id, false)
    const fastening = id === 'seatpost' ? rig.bounds('seat-clamp')
      : id === 'chain' ? new THREE.Box3().setFromCenterAndSize(linkNow().add(rig.body('chain').pos), new THREE.Vector3(0.1, 0.1, 0.1)) : null
    if (!fastening || rig.calm || rig.body(id).mode === 'free') {
      rig.toFloor(id, 0, true)
      actions.landed(id)
      return
    }
    // Move in to see it come undone, then back out to see the part come off.
    rig.toFloor(id, 0, true, () => { closeIn = false; actions.landed(id) })
    closeIn = true
    cam?.focus(fastening, 1, 0.42)
    wake()
  },
  fit(id: PartId) {
    gestures?.cancelAll()
    useBike.getState().setFitted(id, true)
    rig.toMount(id)
    actions.standBack()
    wake()
  },
  /** After a change of mind while the view was close in. */
  standBack() {
    if (closeIn) cam?.home(everything())
    closeIn = false
  },
  /** Keep a part that has just been put down in the picture. */
  landed(id: PartId) {
    const all = everything()
    cam?.include(finalCorners(id), all)
    wake()
  },
  strip() { actions.moveAll(() => useBike.getState().commit(new Set<PartId>(['frame']))) },
  rebuild() { actions.moveAll(() => useBike.getState().commit(new Set(PART_IDS))) },
  undo() {
    actions.moveAll(() => useBike.getState().undo())
  },
  /** Make a change, then move every part that it affects, one shortly after another. */
  moveAll(change: () => void) {
    // Let go of anything being dragged first, so it isn't left behind.
    gestures?.cancelAll()
    const before = useBike.getState().fitted
    change()
    const { fitted } = useBike.getState()
    const order = stripOrder()
    const off = order.filter((id) => before.has(id) && !fitted.has(id))
    const on = order.reverse().filter((id) => !before.has(id) && fitted.has(id))
    off.forEach((id, i) => rig.toFloor(id, i * 0.07, off.length === 1))
    on.forEach((id, i) => rig.toMount(id, undefined, i * 0.07))
    const all = everything()
    if (off.length + on.length > 1 || closeIn) cam?.home(all)
    else cam?.include([...off, ...on].flatMap(finalCorners), all)
    closeIn = false
    wake()
  },
  hint() {
    useBike.getState().hint()
    const { hinted } = useBike.getState()
    if (hinted) cam?.include(finalCorners(hinted.id), everything())
    wake()
  },
  /** Turn and zoom from the keyboard. */
  turn(dx: number, dy: number) {
    cam?.rotate(dx, dy, 400)
    useBike.getState().turned()
    wake()
  },
  zoom(k: number) { cam?.zoomBy(k); wake() },
  wiggle(id: PartId) { rig.wiggle(id); wake() },
  resetView() {
    if (useBike.getState().show) return actions.watch()
    if (actions.watchJob()) return
    cam?.home(everything())
    wake()
  },
  startJob(kind: JobKind, side: Side | null) {
    gestures?.cancelAll()
    useBike.getState().startJob(kind, side)
    if (side && useBike.getState().fitted.size < PART_IDS.length) actions.rebuild()
    else actions.resetView()
  },
  /** Point the camera at a repair step that isn't about moving a part. False if there is none. */
  watchJob(now = false) {
    const { job, mode } = useBike.getState()
    const at = jobStage()
    if (!cam || !job?.side || !at || mode !== 'workshop') return false
    const id = (what: string) => `${job.side}-${what}` as PartId
    const near = (part: PartId, r: number) => {
      const p = spotOnFloor(part, job.kind === 'puncture' ? job.hole : 0)
      return corners(new THREE.Box3().setFromCenterAndSize(p, new THREE.Vector3(r, 0.02, r)))
    }
    cam.bottom = 60
    const chained = (x: number, y: number, z: number, w: number, h: number) =>
      corners(new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, y + BB[1] + LIFT, z), new THREE.Vector3(w, h, 0.02)))
    if (at.kind === 'measure' || at.kind === 'healthy') cam.watch(chained(toolAt.pos.x - 0.015, toolAt.pos.y, toolAt.pos.z, 0.17, 0.08), 0.12, 0.1, now)
    // From the gears at the back to the pedals at the front.
    else if (isWinding(at.kind) || at.kind === 'lube') cam.watch([...chained(-0.42, 0, 0.05, 0.09, 0.2), ...chained(0, 0, 0.08, 0.35, 0.35)], 0.14, 0.08, now)
    else if (at.kind === 'find') cam.watch(finalCorners(id('tube')), 0, 1.15, now)
    else if (at.kind === 'thorn') cam.watch(near(id('tyre'), 0.24), 0, 1.3, now)
    else if (at.kind === 'fix') cam.watch(near(id('tube'), 0.2), 0, 1.1, now)
    else if (at.kind === 'pump' && !useBike.getState().fitted.has(id('wheel'))) {
      const [x, z] = PARTS[id('wheel')].floor.at
      cam.watch([...finalCorners(id('wheel')), new THREE.Vector3(x, 0.5, z - 0.49), new THREE.Vector3(x, 0, z - 0.53)], 0.5, 0.62, now)
    } else if (at.kind === 'push') {
      // Looking into the open side of the caliper.
      const middle = rig.finalBounds(id('caliper'), useBike.getState().fitted).getCenter(new THREE.Vector3())
      cam.watch(corners(new THREE.Box3().setFromCenterAndSize(middle, new THREE.Vector3(0.03, 0.042, 0.062))), job.side === 'front' ? 1.45 : -1.45, 0.6, now)
    } else if (at.kind === 'compare') {
      const old = finalCorners(id('pads')), shift = new THREE.Vector3(NEW_PADS[job.side], 0, 0)
      cam.watch([...old, ...old.map((p) => p.clone().add(shift))], 0.2, 0.3, now)
    } else if (at.kind === 'squeeze') cam.watch(finalCorners(leverFor(job.side)), job.side === 'front' ? Math.PI + 0.35 : -0.35, 0.12, now)
    else if (at.kind === 'move' && at.part === id('pads')) {
      // From the brake's side of the bike, with both the brake and the floor in view. The frame hides it from the other.
      const [x, z] = PARTS[at.part].floor.at
      const spot = new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, 0.01, z), new THREE.Vector3(0.1, 0.02, 0.1))
      cam.watch([...corners(spot), ...finalCorners(id('caliper'))], PADS_FROM[job.side][0], PADS_FROM[job.side][1], now)
    } else return false
    wake()
    return true
  },
  /** Point the camera at what the demo is about. */
  watch(now = false) {
    const { show, look, peek } = useBike.getState()
    if (!cam || !show) return
    cam.bottom = show === 'brake' && look === 'pads' ? 40 : 60
    const around = (x: number, y: number, z: number, r: number, deep = 0.02) =>
      corners(new THREE.Box3(new THREE.Vector3(x - r, y + LIFT - r, z - deep), new THREE.Vector3(x + r, y + LIFT + r, z + deep)))
    if (isCut(show)) {
      // `a` to `b` along the line of the bearings, and how far out to look.
      const { a, b, r, az, el } = PEEKS[peek]
      cam.bottom = 64
      const rims = [a, b].flatMap((k) => [0, 1, 2, 3].map((quarter) => new THREE.Vector3(...onCut(show, r, k, quarter, 1))))
      cam.watch(rims.map((p) => p.setY(p.y + LIFT)), az, el, now)
      return wake()
    }
    if (show === 'drive') cam.watch([...around(REAR_AXLE[0], REAR_AXLE[1], 0, 0.336), ...around(BB[0], BB[1], 0.08, 0.19, 0.06)], 0.3, 0.12, now)
    else if (show === 'gears') cam.watch([...around(REAR_AXLE[0], REAR_AXLE[1] - 0.06, 0.05, 0.115), ...around(BB[0], BB[1], 0.05, 0.11)], -0.62, 0.3, now)
    else if (look === 'pads') cam.watch(around(FRONT_AXLE[0] - 0.056, FRONT_AXLE[1] + 0.05, -0.043, 0.027), -1.64, 0.72, now)
    else if (look === 'lever') cam.watch(finalCorners('left-lever'), Math.PI + 0.35, 0.1, now)
    else cam.watch([...finalCorners('left-lever'), ...finalCorners('front-rotor')], Math.PI + 0.35, 0.15, now)
    wake()
  },
  /** Bring a part chosen from a list into view. */
  find(id: PartId) {
    const { mode, fitted } = useBike.getState()
    const box = rig.finalBounds(id, fitted)
    if (mode === 'workshop' && !fitted.has(id)) {
      // Show where it goes as well, ready to be dragged there.
      const { pos } = rig.mountPose(id)
      cam?.show([...corners(box), pos, pos.clone().add(new THREE.Vector3(0, 0.15, 0))])
    } else {
      const z = box.getCenter(new THREE.Vector3()).z
      cam?.focus(box, Math.abs(z) < 0.025 || (mode === 'workshop' && box.min.y < LIFT / 2) ? 0 : Math.sign(z))
    }
    wake()
  },
}

// Tests render in software, so they skip shadows and smoothing.
const TEST = import.meta.env.MODE === 'e2e'
const GHOST = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false })
const GHOST_NEAR = new THREE.MeshBasicMaterial({ color: '#0fa05a', transparent: true, opacity: 0.8, depthWrite: false })

/** Rings that point things out: red for what is in the way, blue for what to do next. */
const RINGS = Array.from({ length: 4 }, () => {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.82, 1, 48),
    new THREE.MeshBasicMaterial({ color: '#e3262e', depthTest: false, transparent: true }),
  )
  ring.renderOrder = 10
  return ring
})

const Solids = ({ of }: { of: Solid[] }) => of.map(({ g, c }, i) => (
  <mesh key={i} geometry={g} castShadow>
    <meshStandardMaterial {...COLOURS[c]} side={c === 'rubber' ? THREE.DoubleSide : THREE.FrontSide} />
  </mesh>
))

function PartModel({ id }: { id: PartId }) {
  const { solids } = model(id)
  // The chain looks after its own, because its shape changes.
  const moving = id === 'chain' ? [] : [...new Set(solids.flatMap((s) => s.piece ?? []))]
  return (
    <group userData={{ part: id }} ref={(o) => { if (o) rig.objects.set(id, o); else rig.objects.delete(id) }}>
      {id === 'chain' ? <Chain /> : <Solids of={solids.filter((s) => !s.piece)} />}
      {moving.map((name) => (
        <group key={name} matrixAutoUpdate={false} ref={(o) => { if (o) rig.pieces.set(`${id}:${name}`, o) }}>
          <Solids of={solids.filter((s) => s.piece === name)} />
        </group>
      ))}
      {(id === 'front-tube' || id === 'rear-tube') && <primitive object={repair.tube[id === 'front-tube' ? 'front' : 'rear'].group} />}
      {(id === 'front-tyre' || id === 'rear-tyre') && <primitive object={repair.tyre[id === 'front-tyre' ? 'front' : 'rear'].group} />}
      {id === 'seat-clamp' && <primitive object={KEY} />}
      {id === 'front-caliper' && FLUID.map(({ side, mesh }) => <primitive key={side} object={mesh} />)}
      {/* Invisible disc, so a finger between the spokes still takes hold of the wheel. */}
      {(id === 'front-wheel' || id === 'rear-wheel') && (
        <mesh visible={false} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.31, 0.31, 0.016, 32]} /></mesh>
      )}
    </group>
  )
}

const LIVE = liveChain()
const linkNow = () => (rig.body('rear-wheel').mode === 'free' ? LINK.slack : LINK.tight).clone()
const LINK = { tight: quickLinkAt(false), slack: quickLinkAt(true) }

/** The hex key that loosens the seat clamp. Only there while it is turning. */
const KEY = (() => {
  const metal = new THREE.MeshStandardMaterial(COLOURS.metal)
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.05, 6).rotateX(Math.PI / 2).translate(0, 0, 0.034), metal)
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.1, 6).translate(0, 0.05, 0.059), metal)
  const key = new THREE.Group().add(shaft, arm)
  // The head of the clamp's bolt, in the clamp's own space.
  key.position.set(SEAT_UP[0] * -0.0055 - 0.023, SEAT_UP[1] * -0.0055, 0)
  key.visible = false
  for (const m of [shaft, arm]) { m.castShadow = true; m.raycast = () => {} }
  return key
})()

/** Brake fluid behind each front piston. It fills the space the piston leaves. */
const FLUID = [-1, 1].map((side) => {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.0098, 0.0098, 1, 24).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#2f7bff' }))
  mesh.visible = false
  mesh.raycast = () => {}
  return { side, mesh }
})

/** Hangs slack while the rear wheel is out. In the demos, `LIVE` takes its place. */
function Chain() {
  const slack = useBike((s) => s.mode === 'workshop' && s.fitted.has('chain') && !s.fitted.has('rear-wheel'))
  const loose = useMemo(slackChain, [])
  const solids = slack ? loose : model('chain').solids
  return (
    <>
      <group ref={(o) => { if (o) rig.pieces.set('chain:still', o) }}>
        <Solids of={solids.filter((s) => !s.piece)} />
        <group matrixAutoUpdate={false} ref={(o) => { if (o) rig.pieces.set('chain:link', o) }}><Solids of={solids.filter((s) => s.piece)} /></group>
      </group>
      <primitive object={LIVE.group} />
    </>
  )
}

const HOSES = hoses()
const sections = new Sections()
/** What to fit in the picture for each view of a cutaway. */
const PEEKS: Record<CutView, { a: number; b: number; r: number; az: number; el: number }> = {
  'headset-top': { a: 0.122, b: 0.204, r: 0.03, az: 0.3, el: 0.3 }, 'headset-bottom': { a: -0.02, b: 0.03, r: 0.03, az: 0.3, el: 0.25 },
  'headset-both': { a: -0.02, b: 0.204, r: 0.03, az: 0.3, el: 0.2 },
  'bracket-both': { a: -0.085, b: 0.112, r: 0.03, az: -1.35, el: 0.35 }, 'bracket-close': { a: 0.022, b: 0.062, r: 0.028, az: -1.2, el: 0.35 },
  'hub-both': { a: -0.095, b: 0.135, r: 0.066, az: -1.35, el: 0.35 }, 'hub-catches': { a: 0.006, b: 0.018, r: 0.0285, az: 0.25, el: 0.15 },
}
/** Out of the way in close-ups. */
const STAND = new THREE.Group()
/** Where to stand to reach each brake: round the bike, and up. */
const PADS_FROM: Record<Side, [number, number]> = { front: [Math.PI - 0.5, 0.35], rear: [Math.PI + 0.5, 0.35] }
/** How long to stay after a step of a repair, to see it done, such as the patch going on. */
const PAUSE: Record<string, number> = { 'thorn fix': 700, 'fix move': 1300, 'push pads': 900, 'compare pads': 1100, 'pads compare': 500, 'pads move': 1000, 'squeeze done': 900, 'buff done': 1300, 'scrub wipe': 900, 'wipe lube': 900, 'oil buff': 900 }

function Bike() {
  const { camera, gl, scene, size, invalidate, setDpr } = useThree()
  const levels = useMemo(() => levelsFor(window.devicePixelRatio), [])
  const quality = useMemo(() => new Quality(levels.length), [levels])
  /** When the last picture was drawn, if another was due straight after it. */
  const drawn = useRef<number | null>(null)
  const turnedBy = useRef(0)
  const ghost = useRef<{ part: PartId; object: THREE.Object3D } | null>(null)
  const hoseRefs = useRef<(THREE.Group | null)[]>([])
  const view = useMemo(() => new CameraRig(camera as THREE.PerspectiveCamera), [camera])

  useEffect(() => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)')
    const setCalm = () => { rig.calm = calm.matches }
    setCalm()
    calm.addEventListener('change', setCalm)
    cam = view
    wake = invalidate
    const g = new Gestures(gl.domElement, rig, view, invalidate, actions.landed, (on) => { repair.held = on })
    gestures = g
    const detach = g.attach()
    if (TEST) Object.assign(window, { __bike: { g, rig, cam: view, store: useBike, parts: PARTS, gl, setDpr } })
    // Phones may throw the picture away while another app is open.
    const again = () => { drawn.current = null; invalidate() }
    gl.domElement.addEventListener('webglcontextrestored', again)
    document.addEventListener('visibilitychange', again)
    return () => {
      calm.removeEventListener('change', setCalm)
      gl.domElement.removeEventListener('webglcontextrestored', again)
      document.removeEventListener('visibilitychange', again)
      detach()
      gestures = null
    }
  }, [view, gl, invalidate, setDpr])

  useEffect(() => {
    view.resize(size.width, size.height)
    if (useBike.getState().show) actions.watch(true)
    else if (actions.watchJob(true)) { /* done */ }
    else if (view.untouched) view.home(everything(), true)
    invalidate()
  }, [view, size, invalidate])

  const mode = useBike((s) => s.mode)
  const spread = useBike((s) => s.spread)
  const scope = useBike((s) => s.scope)
  const first = useRef(true)
  useEffect(() => {
    gestures?.cancelAll()
    rig.exploreGoal = mode === 'explore' ? 1 : 0
    if (first.current) first.current = false
    else view.home(everything())
    invalidate()
  }, [mode, view, invalidate])
  useEffect(() => {
    const opening = rig.spreadGoal === 0 && spread > 0
    rig.spreadGoal = spread
    rig.scope = scope
    // Most parts spread sideways, which is hard to see from the side.
    if (opening && Math.abs(Math.sin(view.az)) < 0.6) view.glide({ az: 0.85 })
    if (spread > 0) {
      const points = everything()
      view.include(points, points)
    }
    invalidate()
  }, [spread, scope, view, invalidate])

  const { show, look, peek, pedalling, ring, cog, squeeze, spins, open } = useBike()
  useEffect(() => {
    rig.motion.set({ show, pedalling, ring, cog, squeeze, spins, open })
    // The catches click too fast to follow.
    rig.motion.pace = show === 'hub' && peek === 'hub-catches' ? 0.3 : 1
    invalidate()
  }, [show, peek, pedalling, ring, cog, squeeze, spins, open, invalidate])
  const shown = useRef(false)
  useEffect(() => {
    if (show) actions.watch()
    else if (shown.current) actions.resetView()
    shown.current = show !== null
  }, [show, look, peek])

  // Follow the repair from step to step, and stand back again afterwards.
  const job = useBike((s) => s.job)
  const jobKind = useBike((s) => {
    if (!s.job || s.mode !== 'workshop') return null
    const at = stage(s.job, s.fitted)
    // Moving the pads has a view of its own.
    return s.job.kind === 'pads' && at.kind === 'move' && at.part === `${s.job.side}-pads` ? 'pads' : at.kind
  })
  const before = useRef<typeof jobKind>(null)
  const closeUp = useRef(false)
  useEffect(() => {
    const was = before.current
    before.current = jobKind
    const look = () => {
      const watching = actions.watchJob()
      if (closeUp.current && !watching && mode === 'workshop') actions.resetView()
      closeUp.current = watching
    }
    const wait = PAUSE[`${was} ${jobKind}`] ?? 0
    if (!wait) return look()
    const t = setTimeout(look, wait)
    return () => clearTimeout(t)
  }, [jobKind, mode])
  useEffect(() => { invalidate() }, [job, invalidate])

  // Explore fades everything but the chosen part. The workshop lights it up, along
  // with anything in its way.
  const selected = useBike((s) => s.selected)
  const blockers = useBike((s) => (s.message?.tone === 'stop' ? s.message.parts : undefined))
  const guide = useBike((s) => s.guide)
  const message = useBike((s) => s.message)
  useEffect(() => { invalidate() }, [guide, message, invalidate])
  const fitted = useBike((s) => s.fitted)
  useEffect(() => {
    const paint = (object: THREE.Object3D, opacity: number, glow: string | null) => object.traverse((o) => {
      const m = (o as THREE.Mesh).material
      if (!(m instanceof THREE.MeshStandardMaterial)) return
      const fade = opacity < 1
      if (m.transparent !== fade) m.needsUpdate = true
      m.transparent = fade
      m.opacity = opacity
      m.visible = opacity > 0
      m.depthWrite = !fade
      m.emissive.set(glow ?? '#000000')
      m.emissiveIntensity = blockers?.includes(object.userData.part) ? 0.9 : 0.55
      o.castShadow = !fade
    })
    const reading = mode === 'explore' && selected !== null
    const pushing = jobKind === 'push' ? job!.side! : null
    const chaining = jobKind !== null && job?.kind === 'chain' && jobKind !== 'move' && jobKind !== 'done'
    const opacity = (id: PartId) => {
      if (chaining) return LIT.gears.includes(id) ? 1 : 0.1
      if (pushing) return id === `${pushing}-pads` ? 1 : id === `${pushing}-caliper` ? 0.3 : 0
      // See through the caliper, to what is happening inside.
      if (show && LIT[show].includes(id)) return 1
      if (show === 'brake' && id === 'front-caliper') return look === 'pads' ? 0.22 : 0.3
      if (isCut(show) && REPLACED[show].includes(id)) return 0
      // Close up, anything else would only be in the way.
      if (show) return show === 'brake' && look === 'pads' ? 0 : isCut(show) ? 0.05 : 0.1
      return reading && id !== selected ? 0.13 : 1
    }
    for (const [id, object] of rig.objects) {
      const glow = mode === 'explore' ? null : blockers?.includes(id) ? '#ff2a2a' : id === selected ? '#2f7bff' : null
      paint(object, opacity(id), glow)
    }
    // The pistons stay solid inside the see-through caliper.
    const open = show === 'brake' ? 'front' : pushing
    if (open) for (const side of ['left', 'right']) paint(rig.pieces.get(`${open}-caliper:${side}`)!, 1, null)
    hoseRefs.current.forEach((h, i) => {
      // In the brake demo, blue stands for the fluid being pushed along.
      const front = show === 'brake' && i === 0
      if (h && isCut(show)) paint(h, 0, null)
      else if (h) paint(h, pushing ? (i === (pushing === 'front' ? 0 : 1) ? 1 : 0) : front ? 1 : show || reading || chaining ? 0.13 : 1, front ? '#2f7bff' : null)
    })
    invalidate()
    // `fitted` because the chain swaps to a new mesh when the rear wheel moves.
    // `job` itself changes too often, and only its side matters here.
  }, [selected, blockers, mode, fitted, show, look, jobKind, job?.side, invalidate])

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 1 / 20)
    const g = gestures
    if (!g) return
    const time = performance.now()
    if (!TEST && drawn.current !== null && quality.sample(time - drawn.current)) {
      const { dpr, shadow } = levels[quality.level]
      setDpr(dpr)
      scene.traverse((o) => {
        if (!(o instanceof THREE.DirectionalLight) || !o.userData.sun) return
        o.castShadow = shadow > 0
        o.shadow.mapSize.setScalar(shadow || 512)
        o.shadow.map?.dispose()
        o.shadow.map = null
      })
      gl.domElement.dataset.quality = String(quality.level)
    }
    view.tick(dt, rig.calm)
    g.tick(dt)
    rig.tick(dt)
    const still = rig.pieces.get('chain:still')
    if (still) still.visible = !rig.motion.active
    LIVE.group.visible = rig.motion.active

    const mending = useBike.getState().job, at = jobStage()
    repair.update(mending, at, rig, dt, clock.elapsedTime)

    const loosened = rig.undone.seatpost
    KEY.visible = loosened > 0 && loosened < 1
    KEY.rotation.z = loosened * Math.PI * 2.5
    const link = rig.pieces.get('chain:link')
    if (link) {
      // Lifts off and grows a little, or it would be too small to notice.
      const open = rig.undone.chain
      const c = linkNow()
      const k = 1 + open * 1.2
      link.matrix.makeScale(k, k, k).setPosition(c.x * (1 - k), c.y * (1 - k) - open * 0.012, c.z * (1 - k) + open * 0.022)
    }

    // The freehub clicks whenever the wheel outruns the gears.
    const { angle, speed, squeeze: pulled } = rig.motion
    const clicks = Math.floor(((angle.wheel - angle.cassette) / (Math.PI * 2)) * TEETH)
    if (rig.motion.active && clicks > turnedBy.current && (speed.wheel > speed.cassette || rig.motion.winding)) play('tick')
    turnedBy.current = clicks
    // Brake pads rubbing, or air getting out.
    const leaking = mending?.kind === 'puncture' && at?.kind === 'find' && useBike.getState().mode === 'workshop'
    rub(Math.max(Math.max(0, pulled - BITE) * 2 * Math.min(1, speed.front / 3), leaking ? bubbling(mending) * 0.7 : 0, { scrub: 0.6, wipe: 0.25, oil: 0 }[repair.rubbing ?? 'oil']))
    LIVE.paint(repair.grime)
    if (rig.motion.active) LIVE.place(rig.motion.path(), rig.motion.travel)
    const { show: showing } = useBike.getState()
    sections.update(isCut(showing) ? showing : null, useBike.getState().peek, rig.motion, dt, rig.calm)
    STAND.visible = !isCut(showing) && (at?.kind !== 'push' || useBike.getState().mode !== 'workshop')
    for (const { side, mesh } of FLUID) {
      const from = 0.0134 + rig.motion.pad, to = 0.0195
      mesh.visible = showing === 'brake'
      mesh.scale.z = to - from
      mesh.position.z = side * (from + to) / 2
    }
    placeLabels(labelSet(useBike.getState()), showing ? rig.motion.pad : mending?.side ? -repair.out[mending.side] / 1000 : 0, rig.motion.open, rig, (p) => g.toScreen(p), size.width, size.height)
    if (showing === 'brake') {
      hoseRefs.current[0]?.traverse((o) => {
        const m = (o as THREE.Mesh).material
        if (m instanceof THREE.MeshStandardMaterial) m.emissiveIntensity = rig.motion.squeeze * 1.6
      })
    }

    hoseRefs.current.forEach((h, i) => {
      if (h) h.visible = rig.explore === 1 ? rig.spread === 0 : rig.explore === 0 && HOSES[i].needs.every((id) => rig.settled(id))
    })

    if (ghost.current && ghost.current.part !== g.ghost?.part) {
      scene.remove(ghost.current.object)
      ghost.current = null
    }
    if (g.ghost) {
      if (!ghost.current) {
        const object = rig.objects.get(g.ghost.part)!.clone()
        scene.add(object)
        ghost.current = { part: g.ghost.part, object }
      }
      const { object } = ghost.current
      const pose = rig.mountPose(g.ghost.part)
      object.position.copy(pose.pos)
      object.quaternion.copy(pose.quat)
      const material = g.ghost.near ? GHOST_NEAR : GHOST
      object.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          (o as THREE.Mesh).material = material
          o.castShadow = false
        }
      })
    }

    const now = useBike.getState()
    const next = now.mode === 'workshop' && at?.kind === 'move' ? at.part : now.guide?.target
    const told = now.message?.parts ?? (next ? [next] : [])
    // A part in your hand needs no pointing out.
    const circled = told.filter((id) => id !== rig.held).map((id) => rig.bounds(id).getCenter(new THREE.Vector3()))
    if (now.mode === 'workshop' && at?.kind === 'thorn' && mending?.kind === 'puncture' && mending.side) circled.push(repair.thornAt(mending.side, mending.hole, rig))
    // Point out the pedal until it has been turned.
    if (now.mode === 'workshop' && mending?.kind === 'chain' && at && isWinding(at.kind) && wound(mending, at.kind) === 0) circled.push(rig.bounds('right-pedal').getCenter(new THREE.Vector3()))
    RINGS.forEach((ring, i) => {
      const spot = circled[i]
      ring.visible = spot !== undefined
      if (!spot) return
      ring.material.color.set(now.message?.tone === 'stop' ? '#e3262e' : '#1f45c8')
      ring.position.copy(spot)
      const pulse = rig.calm ? 1 : 1 + 0.16 * Math.sin(clock.elapsedTime * 7)
      ring.quaternion.copy(camera.quaternion)
      // About 24 px across at any zoom.
      ring.scale.setScalar(pulse * 24 * (camera.position.distanceTo(ring.position) * 0.536) / size.height)
    })
    const more = rig.busy || repair.busy || view.busy || (circled.length > 0 && !rig.calm)
    drawn.current = more ? time : null
    if (more) invalidate()
  })

  return (
    <>
      {RINGS.map((ring, i) => <primitive key={i} object={ring} />)}
      {PART_IDS.map((id) => <PartModel key={id} id={id} />)}
      <primitive object={repair.pump.group} />
      <primitive object={repair.lever.group} />
      <primitive object={repair.tools.group} />
      <primitive object={sections.group} />
      <primitive object={repair.fresh.front} />
      <primitive object={repair.fresh.rear} />
      {HOSES.map(({ solids }, i) => (
        <group key={i} position-y={LIFT} ref={(o) => { hoseRefs.current[i] = o }}><Solids of={solids} /></group>
      ))}
    </>
  )
}

function Stand() {
  const top = BB[1] + LIFT - 0.027
  return (
    <primitive object={STAND}>
      <mesh position={[0, top / 2, 0]} castShadow>
        <cylinderGeometry args={[0.014, 0.018, top, 20]} /><meshStandardMaterial color="#ffffff" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.008, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.15, 0.155, 0.016, 48]} /><meshStandardMaterial color="#ffffff" roughness={0.5} />
      </mesh>
    </primitive>
  )
}

export function Scene() {
  return (
    <Canvas
      frameloop="demand" dpr={TEST ? 0.6 : [1, 2]} shadows={TEST ? false : 'percentage'} flat
      camera={{ fov: 30, near: 0.05, far: 40 }}
      gl={{ antialias: !TEST, alpha: true, powerPreference: 'high-performance' }}
    >
      <hemisphereLight args={['#ffffff', '#ffdf80', 1.9]} />
      <directionalLight
        userData={{ sun: true }} position={[1.4, 4.2, 2.6]} intensity={2.6} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.004}
        shadow-camera-left={-1.7} shadow-camera-right={1.7} shadow-camera-top={2} shadow-camera-bottom={-2.1} shadow-camera-far={9}
      />
      <directionalLight position={[-2, 1.5, -2.5]} intensity={1.1} />
      <Bike />
      <Stand />
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[14, 14]} /><shadowMaterial color="#7a4b00" opacity={0.3} />
      </mesh>
    </Canvas>
  )
}
