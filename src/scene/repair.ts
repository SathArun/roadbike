import * as THREE from 'three'
import { WHEEL_R } from '../geometry'
import { FULL, PUSHES, SQUEEZES, bubbling, leverFor, type Job, type Side, type Stage } from '../job'
import { PARTS, type PartId } from '../parts'
import { model } from './models'
import { blade } from './motion'
import type { Rig } from './rig'
import { COLOURS, box, collar, hose, rod, weld, type Solid } from './shapes'

/** What the repairs add to the bike, such as a thorn, a pump, worn pads and a tyre lever. */
/** Middle of the thorn, from the middle of the wheel. */
export const THORN_R = WHEEL_R + 0.005
const TUBE_R = 0.3195, TUBE = 0.0088
const BUBBLES = 12
const SIDES: Side[] = ['front', 'rear']
const rad = THREE.MathUtils.degToRad

const quiet = <T extends THREE.Object3D>(o: T, shadow = true) => {
  o.traverse((m) => { m.raycast = () => {}; m.castShadow = shadow })
  return o
}
const meshes = (solids: Solid[]) => weld(solids).map(({ g, c }) => new THREE.Mesh(g, new THREE.MeshStandardMaterial(COLOURS[c])))

function onTube() {
  // A wet sponge to hold against the tube. Turned into place about the middle.
  const sponge = new THREE.Group().add(new THREE.Mesh(
    new THREE.TorusGeometry(0.023, 0.0105, 14, 30).rotateX(Math.PI / 2).translate(TUBE_R, 0, 0),
    new THREE.MeshStandardMaterial({ color: '#1f45c8', roughness: 0.6 }),
  ))
  const bubbles = Array.from({ length: BUBBLES }, () => new THREE.Mesh(
    new THREE.SphereGeometry(0.0125, 16, 12), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.15, emissive: '#9fc4ff', emissiveIntensity: 0.25 }),
  ))
  const hole = new THREE.Group().add(new THREE.Mesh(new THREE.SphereGeometry(0.003, 12, 8).translate(TUBE_R, 0, TUBE), new THREE.MeshBasicMaterial({ color: '#17181c' })))
  const patch = new THREE.Group().add(new THREE.Mesh(
    new THREE.TorusGeometry(TUBE_R, TUBE + 0.0007, 14, 10, 0.085).rotateZ(-0.0425), new THREE.MeshStandardMaterial(COLOURS.dark),
  ))
  const group = quiet(new THREE.Group().add(sponge, hole, patch, ...bubbles), false)
  return { group, sponge, bubbles, hole, patch }
}

function inTyre() {
  const thorn = new THREE.Mesh(
    new THREE.ConeGeometry(0.0042, 0.034, 10).rotateZ(Math.PI / 2).translate(THORN_R, 0, 0.005),
    new THREE.MeshStandardMaterial({ color: '#6a3b12', roughness: 0.7 }),
  )
  return { group: quiet(new THREE.Group().add(thorn)), thorn }
}

/** Stands beside the wheel on the floor, with its hose over the rim to the valve. */
function makePump() {
  const body = meshes([
    box('dark', [0, 0.008, 0], [0.17, 0.016, 0.07]), rod('blue', [0, 0.016, 0], [0, 0.3, 0], 0.019),
    collar('dark', [0, 0.29, 0], [0, 0.315, 0], 0.006, 0.023),
    rod('white', [0.04, 0.03, 0.016], [0.04, 0.03, 0.03], 0.024), rod('red', [0.04, 0.03, 0.03], [0.04, 0.045, 0.031], 0.002),
    hose('black', [[0, 0.04, 0.019], [-0.02, 0.06, 0.08], [0, 0.075, 0.17], [0, 0.045, 0.235], [0, 0.018, 0.246]], 0.0045, 40, 8),
  ])
  const handle = new THREE.Group().add(...meshes([rod('metal', [0, 0.06, 0], [0, 0.33, 0], 0.005), rod('black', [-0.085, 0.335, 0], [0.085, 0.335, 0], 0.0125)]))
  const group = quiet(new THREE.Group().add(...body, handle))
  group.visible = false
  return { group, handle }
}

/** Share of a pad's face left when it is worn out. */
const WORN = 0.22
/** How far each piston sticks out over worn pads, and how far back it is pushed. The second is drawn larger than life. */
const FOLLOWED = 0.002, BACK = 0.0024
/** Which way each caliper opens, as an angle round the wheel's axis. */
export const OPENS: Record<Side, number> = { front: -0.25, rear: Math.PI - 1.2 }
/** New pads lie this far from the old ones, with room for a finger between. */
export const NEW_PADS: Record<Side, number> = { front: -0.055, rear: 0.055 }

/** A plastic tyre lever. Twisting its flat end between the pads forces them apart. */
function makeLever() {
  const tool = new THREE.Group().add(...meshes([
    box('red', [0.045, 0, 0], [0.11, 0.0115, 0.0022]), box('red', [0.125, 0, 0], [0.06, 0.017, 0.007]),
  ]))
  const group = quiet(new THREE.Group().add(tool), false)
  group.visible = false
  return { group, tool }
}

function newPads(side: Side) {
  const group = quiet(new THREE.Group().add(...model(`${side}-pads`).solids.map(({ g, c }) => new THREE.Mesh(g, new THREE.MeshStandardMaterial(COLOURS[c])))))
  group.visible = false
  return group
}

export class Repair {
  readonly lever = makeLever()
  readonly fresh = { front: newPads('front'), rear: newPads('rear') }
  /** How far the pistons are out, in millimetres from where they normally sit. */
  readonly out = { front: 0, rear: 0 }
  private pull = 0
  private firm = 0
  readonly tube = { front: onTube(), rear: onTube() }
  readonly tyre = { front: inTyre(), rear: inTyre() }
  readonly pump = makePump()
  /** How full each tube looks, 0 to 1. */
  private air = { front: 1, rear: 1 }
  private pulled = 0
  private stroke = 0
  private bar = 0
  busy = false
  private first = true

  /** Called once for every picture. */
  update(any: Job | null, at: Stage | null, rig: Rig, dt: number, time: number) {
    const job = any?.kind === 'puncture' ? any : null, pads = any?.kind === 'pads' ? any : null
    this.busy = false
    // Opening a saved repair: start as it was left, without replaying it.
    if (this.first) {
      this.pulled = job?.thornOut ? 1 : 0
      this.bar = job?.bar ?? 0
      this.firm = pads?.firm ?? 0
    }
    const snap = rig.calm || this.first
    this.first = false
    const workshop = rig.exploreGoal === 0
    const near = (v: number, goal: number, secs: number) => {
      const step = snap ? 1 : dt / secs
      if (Math.abs(goal - v) > step) this.busy = true
      return Math.abs(goal - v) <= step ? goal : v + Math.sign(goal - v) * step
    }
    for (const side of SIDES) {
      const mine = workshop && job?.side === side ? job : null
      const { sponge, bubbles, hole, patch } = this.tube[side]
      const { group, thorn } = this.tyre[side]
      const id = `${side}-tube` as PartId
      const loose = rig.body(id).mode === 'free'

      // Flat in the tyre, filled to look for the hole, soft to refit, then pumped up.
      const full = !mine ? 1 : !mine.fixed ? (at?.kind === 'move' ? 0.3 : 1) : loose ? 0.75 : 0.5 + (mine.bar / FULL) * 0.5
      this.air[side] = near(this.air[side], full, 0.8)
      const s = 0.25 + this.air[side] * 0.75
      const matrix = rig.pieces.get(`${id}:air`)?.matrix
      // Keep a flat tube on the floor, not hovering at its usual height.
      matrix?.makeScale(1, 1, s).setPosition(0, 0, loose ? -(1 - s) * TUBE : 0)

      const finding = mine !== null && at?.kind === 'find'
      sponge.visible = finding
      hole.visible = mine !== null && mine.found && !mine.fixed
      patch.visible = mine?.fixed === 'patch'
      if (mine) {
        sponge.rotation.z = rad(mine.search)
        hole.rotation.z = patch.rotation.z = group.rotation.z = rad(mine.hole)
      }
      const strength = finding && mine ? bubbling(mine) : 0
      if (strength > 0 && !rig.calm) this.busy = true
      bubbles.forEach((b, i) => {
        b.visible = strength > i / BUBBLES
        const rise = ((rig.calm ? 0 : time * 0.9) + i * 0.381) % 1
        const a = rad(mine?.hole ?? 0) + Math.sin(i * 2.4) * 0.11
        const r = TUBE_R + Math.cos(i * 4.1) * 0.034
        b.position.set(Math.cos(a) * r, Math.sin(a) * r, TUBE + 0.012 + rise * 0.08)
        b.scale.setScalar((0.45 + 0.55 * ((i * 7) % 5) / 4) * Math.sin(Math.PI * Math.min(1, rise + 0.15)))
      })

      if (mine) {
        this.pulled = near(this.pulled, mine.thornOut ? 1 : 0, 0.5)
        thorn.position.set(this.pulled * 0.09, 0, this.pulled * 0.03)
      }
      group.visible = mine !== null && this.pulled < 1
    }

    const wheel = job?.side ? (`${job.side}-wheel` as PartId) : null
    const { group, handle } = this.pump
    group.visible = workshop && at?.kind === 'pump' && wheel !== null && rig.body(wheel).mode === 'free' && !rig.body(wheel).steps.length
    if (wheel) {
      const [x, z] = PARTS[wheel].floor.at
      group.position.set(x, 0, z - 0.492)
    }
    if (job && job.bar > this.bar) this.stroke = 1
    this.bar = job?.bar ?? 0
    this.stroke = near(this.stroke, 0, 0.45)
    handle.position.y = 0.16 - Math.sin(Math.PI * this.stroke) * 0.15

    // --- brake pads ---
    this.lever.group.visible = false
    for (const side of SIDES) {
      const mine = workshop && pads?.side === side ? pads : null
      const id = `${side}-pads` as PartId
      // Squeezing the lever at the end brings them out to meet the new pads.
      const goal = !mine ? 0 : mine.chosen ? -BACK * (1 - mine.firm / SQUEEZES) : FOLLOWED - (FOLLOWED + BACK) * (mine.pushed / PUSHES)
      this.out[side] = near(this.out[side], goal * 1000, 0.3)
      const out = this.out[side] / 1000, thick = mine && !mine.chosen ? WORN : 1
      // The demos move these pieces themselves.
      if (!rig.motion.active) {
        for (const [name, s] of [['left', -1], ['right', 1]] as const) {
          rig.pieces.get(`${side}-caliper:${name}`)?.matrix.makeTranslation(0, 0, -s * out)
          const z = rig.body(id).mode === 'free' ? 0 : -s * out
          rig.pieces.get(`${id}:${name}`)?.matrix.makeTranslation(0, 0, z)
          // Wears away from the disc's side, and stays on its plate.
          rig.pieces.get(`${id}:${name}-face`)?.matrix.makeScale(1, 1, thick).setPosition(0, 0, s * 0.0041 * (1 - thick) + z)
        }
      }
      const { group, tool } = this.lever
      if (mine && at?.kind === 'push') {
        const { pos, quat } = rig.shown.get(`${side}-caliper`)!
        group.visible = true
        group.position.copy(pos)
        group.quaternion.copy(quat).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), OPENS[side]))
        // Twisted just enough for its edges to touch both pads.
        const gap = 2 * (0.0041 - 0.0026 * (rig.body(id).mode === 'free' ? 0 : thick) - out)
        tool.rotation.x = Math.asin(Math.min(1, Math.max(0, gap - 0.0022) / 0.0115))
      }
      const fresh = this.fresh[side]
      fresh.visible = mine !== null && at?.kind === 'compare' && !rig.body(id).steps.length
      if (fresh.visible) {
        const { pos, quat } = rig.floorPose(id)
        fresh.position.copy(pos).setX(pos.x + NEW_PADS[side])
        fresh.quaternion.copy(quat)
      }
    }
    if (pads && pads.firm > this.firm) this.pull = 1
    this.firm = pads?.firm ?? 0
    this.pull = near(this.pull, 0, 0.6)
    if (!rig.motion.active) {
      for (const side of SIDES) {
        // The first squeezes only take up the gap, so the lever goes a long way.
        const reach = workshop && pads?.side === side ? [1, 1, 0.8, 0.62, 0.45][this.firm] : 0
        rig.pieces.get(`${leverFor(side)}:blade`)?.matrix.copy(blade(reach * Math.sin(Math.PI * this.pull)))
      }
    }
  }

  /** The thorn, in the world. */
  thornAt(side: Side, hole: number, rig: Rig) {
    const { pos, quat } = rig.shown.get(`${side}-tyre`)!
    return new THREE.Vector3(THORN_R, 0, 0.005).applyAxisAngle(new THREE.Vector3(0, 0, 1), rad(hole)).applyQuaternion(quat).add(pos)
  }
}

/** A spot on the loose tube or tyre once it lies on its place on the floor. */
export function spotOnFloor(part: PartId, angle: number, r = TUBE_R): THREE.Vector3 {
  const [x, z] = PARTS[part].floor.at
  return new THREE.Vector3(x + Math.cos(rad(angle)) * r, 0.01, z - Math.sin(rad(angle)) * r)
}
/** Angle round the tube of a place on the floor, and how far it is from the tube. */
export function aroundTube(side: Side, p: THREE.Vector3) {
  const [x, z] = PARTS[`${side}-tube`].floor.at
  const dx = p.x - x, dy = -(p.z - z)
  return { angle: (THREE.MathUtils.radToDeg(Math.atan2(dy, dx)) + 360) % 360, off: Math.abs(Math.hypot(dx, dy) - TUBE_R) }
}
