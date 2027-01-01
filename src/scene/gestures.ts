import * as THREE from 'three'
import { PARTS, REMOVABLE, type PartId } from '../parts'
import { dragTarget, whyBlocked } from '../rules'
import { BB, LIFT } from '../geometry'
import { PUSHES, SQUEEZES, isWinding, leverFor, stage, wind } from '../job'
import { useBike } from '../store'
import { THORN_R, aroundTube, spotOnFloor } from './repair'
import { CHAIN_LENGTH, toolAt } from './chain'
import { PULL_R } from './motion'
import type { CameraRig } from './camera'
import type { Rig } from './rig'

/** Movement below this many pixels is a tap. */
const TAP = 8
/** A loose part this close to its place, in pixels, snaps in. */
const SNAP = 56
const clamp = THREE.MathUtils.clamp

interface P { x: number; y: number }
type Hit = PartId | null

type Mode =
  | { is: 'idle' }
  /** Finger down, not yet moved enough to mean anything. */
  | { is: 'pending'; id: number; start: P; hit: Hit; touch: boolean }
  | { is: 'orbit'; id: number; last: P }
  | { is: 'pinch'; last: { mid: P; gap: number } }
  /** Feeling round a loose tube for the hole. */
  | { is: 'search'; id: number }
  /** Turning the pedals. `wrong` adds up how far they went forwards. */
  | { is: 'wind'; id: number; kind: string; angle: number; wrong: number }
  /** Pulling a fitted part along its path. */
  | { is: 'slide'; id: number; part: PartId; start: P; need: number; grab: P }
  /** Part follows the finger. */
  | {
      is: 'free'; id: number; part: PartId; offset: P; grab: P; depth: number
      refit: boolean; canFit: boolean; startGap: number; armed: boolean; fromQuat: THREE.Quaternion
    }
  /** The finger did something that was refused. Ignore it until it lifts. */
  | { is: 'spent' }

const buzz = (ms: number) => { try { navigator.vibrate?.(ms) } catch { /* not supported */ } }

/**
 * The only code that listens to the canvas. One finger on a loose or fitted part
 * moves it, one finger elsewhere rotates, two fingers always zoom and pan.
 */
export class Gestures {
  /** Where the held part would go, for the ghost. */
  ghost: { part: PartId; near: boolean } | null = null
  private mode: Mode = { is: 'idle' }
  private fingers = new Map<number, P>()
  private ray = new THREE.Raycaster()
  private cameraBefore: number | null = null

  constructor(
    private el: HTMLCanvasElement,
    private rig: Rig,
    private cam: CameraRig,
    private wake: () => void,
    /** A part has just been dropped on the floor. */
    private dropped: (id: PartId) => void,
    /** Someone has taken hold of the pedals, or let go. */
    private holding: (on: boolean) => void,
  ) {}

  attach() {
    const { el } = this
    const block = (e: Event) => e.preventDefault()
    const on: [string, (e: never) => void][] = [
      ['pointerdown', this.down], ['pointermove', this.move],
      ['pointerup', this.up], ['pointercancel', this.cancel], ['lostpointercapture', this.cancel],
      ['wheel', this.wheel], ['contextmenu', block],
      // Older iPhones zoom the page on a pinch unless these are stopped too.
      ['gesturestart', block], ['touchmove', block],
    ]
    for (const [k, f] of on) el.addEventListener(k, f as EventListener, { passive: false })
    window.addEventListener('blur', this.cancelAll)
    return () => {
      for (const [k, f] of on) el.removeEventListener(k, f as EventListener)
      window.removeEventListener('blur', this.cancelAll)
      this.cancelAll()
    }
  }

  // --- pointer events -----------------------------------------------------

  private at(e: PointerEvent | WheelEvent): P {
    const r = this.el.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  private down = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.preventDefault()
    const p = this.at(e)
    this.fingers.set(e.pointerId, p)
    try { this.el.setPointerCapture(e.pointerId) } catch { /* already gone */ }
    if (this.fingers.size === 1) {
      const angle = this.onPedals(p, true)
      if (angle !== null) {
        this.mode = { is: 'wind', id: e.pointerId, kind: this.repairing()!.kind, angle, wrong: 0 }
        this.holding(true)
        this.wake()
        return
      }
      if (this.feel(p, true)) {
        this.mode = { is: 'search', id: e.pointerId }
        this.wake()
        return
      }
      const touch = e.pointerType !== 'mouse'
      this.mode = { is: 'pending', id: e.pointerId, start: p, hit: this.pick(p, touch), touch }
    } else if (this.fingers.size === 2) {
      this.putDown()
      this.holding(false)
      this.mode = { is: 'pinch', last: this.spread() }
    }
    this.wake()
  }

  private move = (e: PointerEvent) => {
    if (!this.fingers.has(e.pointerId)) return
    const p = this.at(e)
    this.fingers.set(e.pointerId, p)
    const m = this.mode
    if (m.is === 'pinch') {
      const now = this.spread()
      this.cam.zoomBy(now.gap / Math.max(1, m.last.gap))
      this.cam.pan(now.mid.x - m.last.mid.x, now.mid.y - m.last.mid.y, this.perPx(this.cam.dist))
      m.last = now
    } else if ('id' in m && m.id === e.pointerId) {
      if (m.is === 'pending' && Math.hypot(p.x - m.start.x, p.y - m.start.y) >= TAP) this.begin(m, p)
      else if (m.is === 'search') this.feel(p, false)
      else if (m.is === 'wind') this.turnPedals(m, p)
      else if (m.is === 'orbit') {
        this.cam.rotate(p.x - m.last.x, p.y - m.last.y, Math.min(this.el.clientWidth, this.el.clientHeight))
        m.last = p
      }
    }
    this.wake()
  }

  private up = (e: PointerEvent) => {
    if (!this.fingers.has(e.pointerId)) return
    // Use the lift position too: a fast flick may send no move event first.
    this.move(e)
    this.tick(0)
    this.fingers.delete(e.pointerId)
    const m = this.mode
    // Tapping parts is for reading about them, not for stopping a demo by accident.
    if (m.is === 'pending') { if (!this.mend(m.start, m.hit) && !useBike.getState().show) useBike.getState().select(m.hit) }
    else if (m.is === 'orbit') useBike.getState().turned()
    else if (m.is === 'slide') this.putDown()
    else if (m.is === 'free') this.drop(m)
    this.afterLift()
  }

  private cancel = (e: PointerEvent) => {
    if (!this.fingers.delete(e.pointerId)) return
    this.putDown()
    this.afterLift()
  }

  cancelAll = () => {
    this.putDown()
    this.fingers.clear()
    this.mode = { is: 'idle' }
    this.holding(false)
    this.wake()
  }

  private afterLift() {
    this.holding(false)
    if (this.fingers.size === 1) {
      const [id, last] = [...this.fingers][0]
      this.mode = { is: 'orbit', id, last }
    } else if (this.fingers.size >= 2) this.mode = { is: 'pinch', last: this.spread() }
    else this.mode = { is: 'idle' }
    this.wake()
  }

  private wheel = (e: WheelEvent) => {
    e.preventDefault()
    this.cam.zoomBy(Math.exp(-clamp(e.deltaY, -120, 120) * 0.0022))
    this.wake()
  }

  // --- repairs ------------------------------------------------------------

  private repairing() {
    const { job, fitted, mode } = useBike.getState()
    return job?.side && mode === 'workshop' ? { job, side: job.side, kind: stage(job, fitted).kind } : null
  }

  /** Move the sponge to the finger. To begin with, the finger has to be on the tube. */
  private feel(p: P, begin: boolean) {
    const r = this.repairing()
    if (r?.kind !== 'find') return false
    const ndc = new THREE.Vector2((p.x / this.el.clientWidth) * 2 - 1, 1 - (p.y / this.el.clientHeight) * 2)
    this.ray.setFromCamera(ndc, this.cam.camera)
    const at = this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.01), new THREE.Vector3())
    if (!at) return false
    const { angle, off } = aroundTube(r.side, at)
    if (begin && off / this.perPx(this.toScreen(at).depth) > 30) return false
    useBike.getState().repair({ search: angle })
    return true
  }

  /** Which way a finger lies from the middle of the cranks, in radians. Null if it isn't on them. */
  private onPedals(p: P, begin: boolean) {
    if (!isWinding(this.repairing()?.kind)) return null
    const ndc = new THREE.Vector2((p.x / this.el.clientWidth) * 2 - 1, 1 - (p.y / this.el.clientHeight) * 2)
    this.ray.setFromCamera(ndc, this.cam.camera)
    const at = this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.07), new THREE.Vector3())
    if (!at) return null
    const x = at.x - BB[0], y = at.y - BB[1] - LIFT, r = Math.hypot(x, y)
    // Too near the middle, a small move is a big turn.
    if (begin && (r > 0.23 || r < 0.03)) return null
    return r < 0.015 ? null : Math.atan2(y, x)
  }

  /** The chain goes round with the pedals, but only backwards. */
  private turnPedals(m: Extract<Mode, { is: 'wind' }>, p: P) {
    const r = this.repairing(), angle = this.onPedals(p, false)
    if (r?.job.kind !== 'chain' || !isWinding(r.kind) || r.kind !== m.kind) {
      // On to the next step. Lift the finger first, so there is time to read it.
      this.holding(false)
      this.mode = { is: 'spent' }
      return
    }
    if (angle === null) return
    const turn = Math.atan2(Math.sin(angle - m.angle), Math.cos(angle - m.angle))
    m.angle = angle
    if (turn > 0) {
      if (useBike.getState().message) useBike.getState().hush()
      useBike.getState().repair(wind(r.job, r.kind, (turn * PULL_R) / CHAIN_LENGTH))
    } else {
      m.wrong -= turn
      if (m.wrong > 0.7) {
        useBike.getState().say('Turn the pedals backwards.')
        m.wrong = -Infinity
      }
    }
  }

  /** A tap that does the current step of a repair, in place of its button. */
  private mend(p: P, hit: Hit) {
    const r = this.repairing()
    if (!r) return false
    const { job, side, kind } = r
    const { repair } = useBike.getState()
    if (job.kind === 'puncture') {
      if (kind !== 'thorn') return false
      const s = this.toScreen(spotOnFloor(`${side}-tyre`, job.hole, THORN_R))
      if (Math.hypot(s.x - p.x, s.y - p.y) > 48) return false
      repair({ thornOut: true })
      return true
    }
    if (job.kind === 'chain') {
      // The checker is held just above the chain.
      const s = this.toScreen(toolAt.pos.clone().add(new THREE.Vector3(BB[0], BB[1] + LIFT + 0.02, 0)))
      if (kind === 'measure' && (hit === 'chain' || Math.hypot(s.x - p.x, s.y - p.y) < 90)) repair({ checked: true })
      // The rest is faded, so a tap on it means nothing.
      return kind !== 'move' && kind !== 'done'
    }
    if (kind === 'push') {
      // Everything else is hidden, so a tap on it means nothing.
      if (hit === `${side}-caliper` || hit === `${side}-pads`) repair({ pushed: Math.min(PUSHES, job.pushed + 1) })
      return true
    }
    if (kind !== 'squeeze' || hit !== leverFor(side)) return false
    repair({ firm: Math.min(SQUEEZES, job.firm + 1) })
    return true
  }

  // --- dragging parts -----------------------------------------------------

  private begin(m: Extract<Mode, { is: 'pending' }>, p: P) {
    const { mode, fitted, select, say, hush } = useBike.getState()
    const part = m.hit && dragTarget(m.hit, fitted)
    // While the pistons or the chain are shown, other parts are hidden and could be dragged by accident.
    const fixing = this.repairing()
    const still = fixing !== null && (fixing.kind === 'push' || (fixing.job.kind === 'chain' && fixing.kind !== 'move' && fixing.kind !== 'done'))
    if (mode === 'explore' || still || !part || PARTS[part].travelsWith === null) {
      this.mode = { is: 'orbit', id: m.id, last: p }
      return
    }
    select(part)
    const blocked = whyBlocked(part, fitted)
    const isOn = fitted.has(part)
    if (blocked) {
      say(blocked.text, blocked.blockers)
      this.rig.wiggle(part)
      if (isOn) {
        this.mode = { is: 'spent' }
        return
      }
    } else hush()

    this.rig.stop(part)
    this.rig.held = part
    const body = this.rig.body(part)
    const s = this.toScreen(body.pos)
    const grab = { x: s.x - m.start.x, y: s.y - m.start.y }
    if (isOn && body.mode === 'mounted') {
      const px = PARTS[part].slide.length / this.perPx(s.depth)
      this.mode = { is: 'slide', id: m.id, part, start: m.start, need: clamp(px, 36, 110), grab }
      this.faceSlide(part)
    } else {
      const mount = this.toScreen(this.rig.mountPose(part).pos)
      this.mode = {
        is: 'free', id: m.id, part, offset: { ...grab }, grab, depth: s.depth,
        refit: true, canFit: !blocked, armed: true, fromQuat: body.quat.clone(),
        startGap: Math.max(SNAP * 1.5, Math.hypot(mount.x - s.x, mount.y - s.y)),
      }
      if (!blocked) this.ghost = { part, near: false }
    }
  }

  /**
   * A part that slides straight at the viewer would not appear to move, so swing
   * the camera round to see it come out.
   */
  private faceSlide(part: PartId) {
    const view = new THREE.Vector3()
    this.cam.camera.getWorldDirection(view)
    if (Math.abs(view.dot(this.rig.slideDir(part))) < 0.7) return
    this.cameraBefore ??= this.cam.az
    const side = this.rig.body(part).pos.x >= 0 ? 1 : -1
    this.cam.glide({ az: side * 1.15 })
  }

  /** Called every frame, because the camera may move under a still finger. */
  tick(dt: number) {
    const m = this.mode
    if (m.is === 'slide') {
      const p = this.fingers.get(m.id)!
      const k = Math.max(0, Math.hypot(p.x - m.start.x, p.y - m.start.y) - TAP) / m.need
      const body = this.rig.body(m.part)
      const { length } = PARTS[m.part].slide
      body.slide = Math.min(1, k) * length
      if (k < 1) return
      const pose = this.rig.mountPose(m.part, length)
      const s = this.toScreen(pose.pos)
      this.rig.hold(m.part, pose.pos, pose.quat)
      this.ghost = { part: m.part, near: false }
      this.mode = {
        is: 'free', id: m.id, part: m.part, offset: { x: s.x - p.x, y: s.y - p.y }, grab: m.grab,
        depth: s.depth, refit: false, canFit: true, armed: false, startGap: 1, fromQuat: pose.quat.clone(),
      }
      buzz(12)
    } else if (m.is === 'free') {
      const p = this.fingers.get(m.id)!
      // Ease the part back under the finger at the point it was picked up.
      const e = Math.exp(-9 * dt)
      m.offset.x = m.grab.x + (m.offset.x - m.grab.x) * e
      m.offset.y = m.grab.y + (m.offset.y - m.grab.y) * e
      const x = p.x + m.offset.x
      const y = p.y + m.offset.y
      const mount = this.rig.mountPose(m.part)
      const goal = this.toScreen(mount.pos)
      const gap = Math.hypot(goal.x - x, goal.y - y)
      if (gap > SNAP * 1.25) m.armed = true
      const near = m.armed && m.canFit && gap < SNAP
      if (this.ghost) {
        if (near && !this.ghost.near) buzz(6)
        this.ghost = { part: m.part, near }
      }
      // A part lifted off the floor comes towards its place as it nears it.
      const t = m.refit && m.canFit ? clamp(1 - gap / m.startGap, 0, 1) : 0
      const depth = m.depth + (goal.depth - m.depth) * t
      const turn = THREE.MathUtils.smoothstep(t, 0, 0.6)
      this.rig.hold(m.part, this.fromScreen(x, y, depth), m.fromQuat.clone().slerp(mount.quat, turn))
    }
  }

  private drop(m: Extract<Mode, { is: 'free' }>) {
    const { setFitted } = useBike.getState()
    const near = this.ghost?.near ?? false
    this.release()
    if (near) {
      this.rig.toMount(m.part, () => buzz(18))
      setFitted(m.part, true)
    } else {
      this.rig.toFloor(m.part)
      setFitted(m.part, false)
      this.dropped(m.part)
    }
  }

  /** Abandon whatever is being dragged and send it back where it came from. */
  private putDown() {
    const m = this.mode
    if (m.is !== 'slide' && m.is !== 'free') return
    this.release()
    if (m.is === 'slide') this.rig.springBack(m.part)
    else if (useBike.getState().fitted.has(m.part)) this.rig.toMount(m.part)
    else this.rig.toFloor(m.part)
  }

  private release() {
    this.rig.held = null
    this.ghost = null
    if (this.cameraBefore !== null) this.cam.glide({ az: this.cameraBefore })
    this.cameraBefore = null
  }

  // --- finding things -----------------------------------------------------

  /**
   * Which part is under a finger, allowing for thin parts and big fingertips.
   * A small part near the finger beats a large one under it. In the workshop a
   * part that can move beats one that can't. Something you touch that can move
   * is what you get, unless only its edge was near.
   */
  pick(p: P, touch: boolean): Hit {
    const { mode, fitted, job } = useBike.getState()
    const workshop = mode === 'workshop'
    const reach = touch ? 24 : 14
    const direct = this.cast(p)
    // Just missed something? Feel around for the nearest part, such as a fork leg.
    let under = direct
    let miss = 0
    if (!direct || (workshop && !PARTS[direct].travelsWith)) {
      search: for (const r of touch ? [6, 12, 18, 23] : [4, 8]) {
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2
          const hit = this.cast({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r })
          if (!hit || !PARTS[hit].travelsWith) continue
          under = hit
          miss = r
          break search
        }
      }
    }
    // The pads sit inside the caliper, so when it's time to take them out, that is what you can touch.
    const at = workshop && job ? stage(job, fitted) : null
    if (at?.kind === 'move' && !at.on && at.part.endsWith('-pads') && under === at.part.replace('pads', 'caliper')) return at.part
    // Reading about a part: what you touched is what you meant.
    if (!workshop && direct) return direct

    const free = (id: PartId) => workshop && whyBlocked(dragTarget(id, fitted), fitted) === null
    const holding = under !== null && free(under)
    // Touching a blocked part, you may well mean the small thing that blocks it.
    const inTheWay = under && workshop ? whyBlocked(dragTarget(under, fitted), fitted)?.blockers ?? [] : []
    let best = under
    let bestScore = under && PARTS[under].travelsWith
      ? miss + (workshop && !holding ? reach : 0)
      : reach
    for (const id of REMOVABLE) {
      if (id === under) continue
      const box = this.rig.bounds(id)
      const s = this.toScreen(box.getCenter(new THREE.Vector3()))
      // The middle dimension: a long thin axle is as hard to hit as a small ring.
      const size = box.getSize(new THREE.Vector3()).toArray().sort((a, b) => a - b)[1] / this.perPx(s.depth)
      if (size > 40) continue
      const gap = Math.hypot(s.x - p.x, s.y - p.y)
      if (gap > reach) continue
      const score = gap + (workshop && !free(id) ? reach * 0.7 : 0) + (under && !inTheWay.includes(id) ? reach * 0.6 : 0)
      if (score < bestScore) [best, bestScore] = [id, score]
    }
    return best
  }

  private cast(p: P): Hit {
    const ndc = new THREE.Vector2((p.x / this.el.clientWidth) * 2 - 1, 1 - (p.y / this.el.clientHeight) * 2)
    this.ray.setFromCamera(ndc, this.cam.camera)
    const hit = this.ray.intersectObjects([...this.rig.objects.values()], true)[0]
    for (let o: THREE.Object3D | null = hit?.object ?? null; o; o = o.parent) {
      if (o.userData.part) return o.userData.part as PartId
    }
    return null
  }

  private spread() {
    const [a, b] = [...this.fingers.values()]
    return { mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, gap: Math.hypot(a.x - b.x, a.y - b.y) }
  }

  /** Metres covered by one pixel, at a distance in front of the camera. */
  private perPx(depth: number) {
    const fov = THREE.MathUtils.degToRad(this.cam.camera.fov)
    return (2 * depth * Math.tan(fov / 2)) / this.el.clientHeight
  }

  toScreen(v: THREE.Vector3) {
    const depth = -v.clone().applyMatrix4(this.cam.camera.matrixWorldInverse).z
    const n = v.clone().project(this.cam.camera)
    return { x: ((n.x + 1) / 2) * this.el.clientWidth, y: ((1 - n.y) / 2) * this.el.clientHeight, depth }
  }

  private fromScreen(x: number, y: number, depth: number) {
    const k = this.perPx(depth)
    return new THREE.Vector3((x - this.el.clientWidth / 2) * k, (this.el.clientHeight / 2 - y) * k, -depth)
      .applyMatrix4(this.cam.camera.matrixWorld)
  }
}
