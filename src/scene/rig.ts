import * as THREE from 'three'
import { LIFT } from '../geometry'
import { PARTS, PART_IDS, type PartId } from '../parts'

/**
 * Where every part is, and how it gets there. Lives outside React: it is read and
 * written once per drawn frame.
 */
type Step =
  | { kind: 'slide'; to: number; secs: number }
  | { kind: 'travel'; to: 'floor' | 'mount'; secs: number; arc: number }
  | { kind: 'call'; fn: () => void }

interface Body {
  /** mounted: follows its parent, offset along the slide path. free: own position. */
  mode: 'mounted' | 'free'
  slide: number
  pos: THREE.Vector3
  quat: THREE.Quaternion
  steps: Step[]
  /** Progress of the current step, and where it began. */
  t: number
  from: { slide: number; pos: THREE.Vector3; quat: THREE.Quaternion } | null
  wiggle: number
}

const V = (v: readonly number[]) => new THREE.Vector3(v[0], v[1], v[2])
const ease = (t: number) => 1 - (1 - t) ** 3
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)

export class Rig {
  readonly objects = new Map<PartId, THREE.Group>()
  readonly bodies = new Map<PartId, Body>()
  held: PartId | null = null
  /** With reduced motion, things jump to where they are going. */
  calm = false

  constructor() {
    for (const id of PART_IDS) {
      this.bodies.set(id, {
        mode: 'mounted', slide: 0, pos: new THREE.Vector3(), quat: new THREE.Quaternion(),
        steps: [], t: 0, from: null, wiggle: 0,
      })
    }
    this.place()
  }

  body(id: PartId) { return this.bodies.get(id)! }

  /** Pose of a part when attached to whatever it travels with, slid out by `slide`. */
  mountPose(id: PartId, slide = 0) {
    const part = PARTS[id]
    const parent = part.travelsWith ? this.body(part.travelsWith) : null
    const quat = parent ? parent.quat.clone() : new THREE.Quaternion()
    const pos = V(part.mount).addScaledVector(V(part.slide.dir), slide).applyQuaternion(quat)
    return { pos: pos.add(parent ? parent.pos : new THREE.Vector3(0, LIFT, 0)), quat }
  }

  slideDir(id: PartId) {
    const parent = PARTS[id].travelsWith
    const d = V(PARTS[id].slide.dir)
    return parent ? d.applyQuaternion(this.body(parent).quat) : d
  }

  floorPose(id: PartId) {
    const { pos, rot } = PARTS[id].floor
    return { pos: V(pos), quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)) }
  }

  /** Put a part exactly where the finger wants it. */
  hold(id: PartId, pos: THREE.Vector3, quat: THREE.Quaternion) {
    const b = this.body(id)
    b.mode = 'free'
    b.pos.copy(pos)
    b.quat.copy(quat)
  }

  stop(id: PartId) {
    const b = this.body(id)
    b.steps = []
    b.from = null
    b.t = 0
  }

  private run(id: PartId, steps: Step[]) {
    this.stop(id)
    this.body(id).steps = steps
  }

  springBack(id: PartId) { this.run(id, [{ kind: 'slide', to: 0, secs: 0.22 }]) }

  toFloor(id: PartId, done?: () => void) {
    const steps: Step[] = []
    const b = this.body(id)
    if (b.mode === 'mounted') steps.push({ kind: 'slide', to: PARTS[id].slide.length, secs: 0.4 })
    steps.push({ kind: 'travel', to: 'floor', secs: 0.5, arc: 0.06 })
    if (done) steps.push({ kind: 'call', fn: done })
    this.run(id, steps)
  }

  toMount(id: PartId, done?: () => void) {
    const steps: Step[] = []
    if (this.body(id).mode === 'free') steps.push({ kind: 'travel', to: 'mount', secs: 0.45, arc: 0.04 })
    steps.push({ kind: 'slide', to: 0, secs: 0.3 })
    if (done) steps.push({ kind: 'call', fn: done })
    this.run(id, steps)
  }

  wiggle(id: PartId) { this.body(id).wiggle = 0.45 }

  get busy() {
    if (this.held) return true
    for (const b of this.bodies.values()) if (b.steps.length || b.wiggle > 0) return true
    return false
  }

  tick(dt: number) {
    for (const id of PART_IDS) {
      const b = this.body(id)
      if (b.wiggle > 0) b.wiggle = this.calm ? 0 : Math.max(0, b.wiggle - dt)
      this.advance(id, b, dt)
      // Parents come first in PART_IDS, so children always follow an up-to-date pose.
      if (b.mode === 'mounted') {
        const p = this.mountPose(id, b.slide)
        b.pos.copy(p.pos)
        b.quat.copy(p.quat)
      }
    }
    this.place()
  }

  private advance(id: PartId, b: Body, dt: number) {
    const step = b.steps[0]
    if (!step) return
    if (step.kind === 'call') {
      b.steps.shift()
      step.fn()
      return
    }
    b.from ??= { slide: b.slide, pos: b.pos.clone(), quat: b.quat.clone() }
    b.t = this.calm ? 1 : Math.min(1, b.t + dt / step.secs)
    if (step.kind === 'slide') {
      b.slide = b.from.slide + (step.to - b.from.slide) * ease(b.t)
    } else {
      const goal = step.to === 'floor' ? this.floorPose(id) : this.mountPose(id, PARTS[id].slide.length)
      const k = easeInOut(b.t)
      b.mode = 'free'
      b.pos.lerpVectors(b.from.pos, goal.pos, k)
      b.pos.y += Math.sin(Math.PI * k) * step.arc
      b.quat.slerpQuaternions(b.from.quat, goal.quat, k)
      if (b.t === 1 && step.to === 'mount') {
        b.mode = 'mounted'
        b.slide = PARTS[id].slide.length
      }
    }
    if (b.t === 1) {
      b.steps.shift()
      b.t = 0
      b.from = null
    }
  }

  private place() {
    for (const [id, o] of this.objects) {
      const b = this.body(id)
      o.position.copy(b.pos)
      o.quaternion.copy(b.quat)
      if (b.wiggle > 0) o.position.x += Math.sin(b.wiggle * 48) * 0.009 * (b.wiggle / 0.45)
    }
  }
}
