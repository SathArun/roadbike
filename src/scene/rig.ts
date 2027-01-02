import * as THREE from 'three'
import { LIFT } from '../geometry'
import { PARTS, PART_IDS, type GroupId, type PartId } from '../parts'
import { model, turnedBox } from './models'
import { Motion } from './motion'

/**
 * Where every part is, and how it gets there. Lives outside React: it is read and
 * written once per drawn frame.
 *
 * `bodies` is the workshop: what is on, off or in between. Explore shows the whole
 * bike instead, without disturbing that, by blending `shown` between the two.
 */
type Step =
  | { kind: 'slide'; to: number; secs: number }
  | { kind: 'travel'; to: 'floor' | 'mount'; secs: number; arc: number }
  | { kind: 'wait'; secs: number }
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
  /** Being undone before it comes off. */
  opening: boolean
}

const V = (v: readonly number[]) => new THREE.Vector3(v[0], v[1], v[2])
const ease = (t: number) => 1 - (1 - t) ** 3
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)

export class Rig {
  readonly objects = new Map<PartId, THREE.Group>()
  /** Pieces that move inside a part, as 'part:piece'. */
  readonly pieces = new Map<string, THREE.Object3D>()
  /** What turns and slides in the demos. Only affects Explore. */
  readonly motion = new Motion()
  private posed = false
  /** How far the seat clamp's bolt and the chain's quick link are undone, 0 to 1. */
  readonly undone = { seatpost: 0, chain: 0 }
  /** Told when a part comes off, reaches the floor, or is back in place. */
  heard: (what: 'off' | 'floor' | 'on') => void = () => {}
  private wasFree = new Set<PartId>()
  readonly bodies = new Map<PartId, Body>()
  /** Where each part is drawn. */
  readonly shown = new Map<PartId, { pos: THREE.Vector3; quat: THREE.Quaternion }>()
  /** 1 = Explore, 0 = Workshop, and the value it is heading for. */
  explore = 1
  exploreGoal = 1
  spread = 0
  spreadGoal = 0
  scope: GroupId | null = null
  held: PartId | null = null
  /** With reduced motion, things jump to where they are going. */
  calm = false

  constructor() {
    for (const id of PART_IDS) {
      this.bodies.set(id, {
        mode: 'mounted', slide: 0, pos: new THREE.Vector3(), quat: new THREE.Quaternion(),
        steps: [], t: 0, from: null, wiggle: 0, opening: false,
      })
      this.shown.set(id, { pos: new THREE.Vector3(), quat: new THREE.Quaternion() })
    }
    this.tick(0)
  }

  /** Start from saved progress, with nothing moving. */
  restore(fitted: ReadonlySet<PartId>, exploring: boolean) {
    this.explore = this.exploreGoal = exploring ? 1 : 0
    const loose = PART_IDS.filter((id) => !fitted.has(id))
    for (const id of loose) this.body(id).mode = 'free'
    for (const id of loose) {
      const { pos, quat } = this.floorPose(id)
      this.hold(id, pos, quat)
      this.wasFree.add(id)
    }
    for (const id of ['seatpost', 'chain'] as const) this.undone[id] = this.undoneGoal(id)
    this.tick(0)
  }

  /** The bolt stays loose while the post is out. The link is only open while the chain moves. */
  private undoneGoal(id: 'seatpost' | 'chain') {
    const b = this.body(id)
    const moving = b.opening || (b.mode === 'mounted' && b.slide > 0) || this.held === id
    return moving || (b.mode === 'free' && (id === 'seatpost' || b.steps.length > 0)) ? 1 : 0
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

  /** Resting on the floor: middle over its spot, lowest point touching the ground. */
  floorPose(id: PartId) {
    const { at, rot } = PARTS[id].floor
    const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot))
    const own = turnedBox(id, id)
    const middle = own.getCenter(new THREE.Vector3())
    // Anything still attached has to clear the floor as well.
    let low = own.min.y
    const offsets = new Map<PartId, THREE.Vector3>([[id, new THREE.Vector3()]])
    for (const child of PART_IDS) {
      const base = PARTS[child].travelsWith && offsets.get(PARTS[child].travelsWith!)
      if (!base || this.body(child).mode !== 'mounted') continue
      const offset = base.clone().add(V(PARTS[child].mount))
      offsets.set(child, offset)
      low = Math.min(low, turnedBox(child, id).min.y + offset.clone().applyQuaternion(quat).y)
    }
    return { pos: new THREE.Vector3(at[0] - middle.x, 0.002 - low, at[1] - middle.z), quat }
  }

  /** Where a part sits on the finished bike, spread apart as Explore asks. */
  private explorePos(id: PartId, spread = this.spread) {
    const pos = new THREE.Vector3(0, LIFT, 0)
    for (let p: PartId | null = id; p; p = PARTS[p].travelsWith) {
      pos.add(V(PARTS[p].mount))
      if (!this.scope || PARTS[p].group === this.scope) pos.addScaledVector(V(PARTS[p].spread), spread)
    }
    return pos
  }

  /** Box around a part as drawn. */
  bounds(id: PartId) {
    const { pos, quat } = this.shown.get(id)!
    return model(id).box.clone().applyMatrix4(new THREE.Matrix4().compose(pos, quat, new THREE.Vector3(1, 1, 1)))
  }

  /** Box around a part once everything has finished moving. */
  finalBounds(id: PartId, fitted: ReadonlySet<PartId>) {
    const pose = (p: PartId): { pos: THREE.Vector3; quat: THREE.Quaternion } => {
      if (this.exploreGoal === 1) return { pos: this.explorePos(p, this.spreadGoal), quat: new THREE.Quaternion() }
      const parent = PARTS[p].travelsWith
      if (!parent) return { pos: new THREE.Vector3(0, LIFT, 0), quat: new THREE.Quaternion() }
      if (!fitted.has(p)) return this.floorPose(p)
      const on = pose(parent)
      return { pos: V(PARTS[p].mount).applyQuaternion(on.quat).add(on.pos), quat: on.quat }
    }
    const { pos, quat } = pose(id)
    return model(id).box.clone().applyMatrix4(new THREE.Matrix4().compose(pos, quat, new THREE.Vector3(1, 1, 1)))
  }

  /** On the bike and not moving, all the way down to the frame. */
  settled(id: PartId): boolean {
    const b = this.body(id)
    const parent = PARTS[id].travelsWith
    return b.mode === 'mounted' && b.slide === 0 && (!parent || this.settled(parent))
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
    b.opening = false
    b.from = null
    b.t = 0
  }

  private run(id: PartId, steps: Step[]) {
    this.stop(id)
    this.body(id).steps = steps
  }

  springBack(id: PartId) { this.run(id, [{ kind: 'slide', to: 0, secs: 0.22 }]) }

  /**
   * `undo` shows the fastening being undone first, for the parts that have one, and
   * `undone` is called when it is.
   */
  toFloor(id: PartId, delay = 0, undo = false, undone?: () => void) {
    const steps: Step[] = [{ kind: 'wait', secs: delay }]
    const b = this.body(id)
    if (undo && b.mode === 'mounted' && id in this.undone) {
      steps.push(
        { kind: 'wait', secs: 0.4 }, { kind: 'call', fn: () => { b.opening = true } },
        { kind: 'wait', secs: 0.75 }, { kind: 'call', fn: () => undone?.() },
      )
    }
    if (b.mode === 'mounted') steps.push({ kind: 'slide', to: PARTS[id].slide.length, secs: 0.4 })
    steps.push({ kind: 'travel', to: 'floor', secs: 0.5, arc: 0.06 }, { kind: 'call', fn: () => { b.opening = false; this.settle(id); this.heard('floor') } })
    this.run(id, steps)
  }

  toMount(id: PartId, done?: () => void, delay = 0) {
    const steps: Step[] = [{ kind: 'wait', secs: delay }]
    if (this.body(id).mode === 'free') steps.push({ kind: 'travel', to: 'mount', secs: 0.45, arc: 0.04 })
    steps.push({ kind: 'slide', to: 0, secs: 0.3 }, { kind: 'call', fn: () => { this.settle(id); this.heard('on'); done?.() } })
    this.run(id, steps)
  }

  /** What a loose part rests on changes as things are added to it or taken off. */
  private settle(id: PartId) {
    for (let p = PARTS[id].travelsWith; p; p = PARTS[p].travelsWith) {
      const b = this.body(p)
      if (b.mode === 'free' && !b.steps.length && this.held !== p) {
        this.run(p, [{ kind: 'travel', to: 'floor', secs: 0.2, arc: 0 }])
      }
    }
  }

  wiggle(id: PartId) { this.body(id).wiggle = 0.45 }

  get busy() {
    if (this.held || this.explore !== this.exploreGoal || this.spread !== this.spreadGoal) return true
    if (this.motion.busy) return true
    for (const id of ['seatpost', 'chain'] as const) if (this.undone[id] !== this.undoneGoal(id)) return true
    for (const b of this.bodies.values()) if (b.steps.length || b.wiggle > 0) return true
    return false
  }

  tick(dt: number) {
    const near = (v: number, goal: number, step: number) =>
      this.calm || Math.abs(goal - v) <= step ? goal : v + Math.sign(goal - v) * step
    this.explore = near(this.explore, this.exploreGoal, dt / 0.55)
    this.spread = near(this.spread, this.spreadGoal, dt / 0.3)
    for (const id of PART_IDS) {
      const b = this.body(id)
      if (b.wiggle > 0) b.wiggle = this.calm ? 0 : Math.max(0, b.wiggle - dt)
      this.advance(id, b, dt)
      // Parents come first in PART_IDS, so children always follow an up-to-date pose.
      if (b.mode === 'mounted') {
        const p = this.mountPose(id, b.slide)
        b.pos.copy(p.pos)
        b.quat.copy(p.quat)
        this.wasFree.delete(id)
      } else if (!this.wasFree.has(id)) {
        this.wasFree.add(id)
        this.heard('off')
      }
    }
    for (const id of ['seatpost', 'chain'] as const) this.undone[id] = near(this.undone[id], this.undoneGoal(id), dt / 0.55)
    this.motion.tick(dt, this.calm)
    this.place()
    // One last time after a demo ends, to put every piece back.
    if (this.motion.active || this.posed) {
      for (const [name, matrix] of Object.entries(this.motion.pieces())) this.pieces.get(name)?.matrix.copy(matrix)
      this.posed = this.motion.active
    }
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
    b.t = this.calm || step.secs === 0 ? 1 : Math.min(1, b.t + dt / step.secs)
    if (step.kind === 'wait') {
      if (b.t < 1) return
    } else if (step.kind === 'slide') {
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
    const k = easeInOut(this.explore)
    for (const id of PART_IDS) {
      const b = this.body(id)
      const s = this.shown.get(id)!
      s.pos.copy(b.pos)
      s.quat.copy(b.quat)
      // Pedalling backwards to clean the chain.
      if (this.motion.active && b.mode === 'mounted' && !b.steps.length) this.motion.turn(id, s.pos, s.quat, LIFT)
      if (k > 0) {
        const pos = this.explorePos(id), quat = new THREE.Quaternion()
        this.motion.turn(id, pos, quat, LIFT)
        s.pos.lerp(pos, k)
        s.quat.slerp(quat, k)
      }
      const o = this.objects.get(id)
      if (!o) continue
      o.position.copy(s.pos)
      o.quaternion.copy(s.quat)
      if (b.wiggle > 0) o.position.x += Math.sin(b.wiggle * 48) * 0.009 * (b.wiggle / 0.45)
    }
  }
}
