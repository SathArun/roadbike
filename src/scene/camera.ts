import * as THREE from 'three'

const clamp = THREE.MathUtils.clamp
const TURN = Math.PI * 2
/** The view that shows the bike best: from the drive side, slightly ahead. */
const HOME = { az: 0.3, el: 0.3 }
/** Pixels to keep clear: title at the top, and the sides. */
const TOP = 62
const EDGE = 12

interface Goal { az?: number; el?: number; dist?: number; target?: THREE.Vector3 }

/** Rotate, pan and zoom around a point. Azimuth 0 looks at the drive side. */
export class CameraRig {
  az = HOME.az
  el = HOME.el
  dist = 5
  readonly target = new THREE.Vector3(0.05, 0.6, 0.2)
  /** Pixels to keep clear at the bottom, where the corner buttons are. */
  bottom = 26
  /** True until someone moves the view themselves. */
  untouched = true
  private width = 1
  private height = 1
  private goal: Goal | null = null

  constructor(readonly camera: THREE.PerspectiveCamera) {}

  get busy() { return this.goal !== null }

  resize(width: number, height: number) {
    this.width = width
    this.height = height
    this.apply()
  }

  rotate(dx: number, dy: number, size: number) {
    this.moved()
    this.az -= (dx / size) * Math.PI * 1.3
    this.el = clamp(this.el + (dy / size) * Math.PI * 1.1, 0.03, 1.45)
    this.apply()
  }

  zoomBy(k: number) {
    this.moved()
    this.dist = clamp(this.dist / k, 0.35, 16)
    this.apply()
  }

  /** Move with the fingers: `perPx` is metres per pixel at the target. */
  pan(dx: number, dy: number, perPx: number) {
    this.moved()
    const e = this.camera.matrixWorld.elements
    this.target.x = clamp(this.target.x - (e[0] * dx - e[4] * dy) * perPx, -1.5, 1.5)
    this.target.y = clamp(this.target.y - (e[1] * dx - e[5] * dy) * perPx, 0, 1.6)
    this.target.z = clamp(this.target.z - (e[2] * dx - e[6] * dy) * perPx, -1.6, 2.2)
    this.apply()
  }

  private moved() {
    this.goal = null
    this.untouched = false
  }

  /** Ease to a new view, turning the short way round. */
  glide(goal: Goal) {
    const next = { ...this.goal, ...goal }
    if (goal.az !== undefined) {
      next.az = this.az + ((((goal.az - this.az) % TURN) + TURN * 1.5) % TURN) - Math.PI
    }
    this.goal = next
  }

  /** Back to the standard view, with all these points in the picture. */
  home(points: THREE.Vector3[], now = false) {
    this.untouched = true
    this.goal = null
    const goal = { ...HOME, ...this.frame(points, HOME.az, HOME.el) }
    if (!now) return this.glide(goal)
    this.az = goal.az
    this.el = goal.el
    this.dist = goal.dist
    this.target.copy(goal.target)
    this.apply()
  }

  /** Pull back, without turning, if any of these points is out of the picture. */
  include(visible: THREE.Vector3[], all: THREE.Vector3[]) {
    const out = visible.some((p) => {
      const n = p.clone().project(this.camera)
      const x = ((n.x + 1) / 2) * this.width, y = ((1 - n.y) / 2) * this.height
      return x < 4 || x > this.width - 4 || y < TOP * 0.7 || y > this.height - this.bottom + 8
    })
    if (out) this.glide(this.frame(all, this.goal?.az ?? this.az, this.goal?.el ?? this.el))
  }

  /** Show these points from a set angle, as close as they allow. */
  watch(points: THREE.Vector3[], az: number, el: number, now = false) {
    this.untouched = false
    const goal = { az, el, ...this.frame(points, az, el, 0.2) }
    if (!now) return this.glide(goal)
    this.goal = null
    Object.assign(this, { az, el, dist: goal.dist })
    this.target.copy(goal.target)
    this.apply()
  }

  /** Show these points without turning. */
  show(points: THREE.Vector3[]) {
    this.untouched = false
    this.glide(this.frame(points, this.az, this.el))
  }

  /** Close in on one part, from the side of the bike it is on. */
  focus(box: THREE.Box3, side: number, closest = 0.75) {
    this.untouched = false
    const target = box.getCenter(new THREE.Vector3())
    const r = box.getSize(new THREE.Vector3()).length() / 2
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2) * Math.min(1, this.width / this.height)
    const goal: Goal = { target, dist: Math.max(closest, (r * 2) / tan) }
    const facing = Math.cos(this.az)
    if (side < 0 && facing > -0.3) goal.az = Math.PI - 0.5
    else if (side > 0 && facing < 0.3) goal.az = 0.45
    this.glide(goal)
  }

  /** The closest view from this angle that holds every point. */
  private frame(points: THREE.Vector3[], az: number, el: number, closest = 0.5) {
    const toward = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el))
    const right = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az))
    const up = toward.clone().cross(right)
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2)
    const perPx = (2 * tan) / this.height
    // Half sizes of the free area, and how far its middle sits below the true middle.
    const tx = (this.width / 2 - EDGE) * perPx
    const ty = ((this.height - TOP - this.bottom) / 2) * perPx
    const drop = ((TOP - this.bottom) / 2) * perPx
    const target = new THREE.Box3().setFromPoints(points).getCenter(new THREE.Vector3())
    let dist = 5
    for (let i = 0; i < 12; i++) {
      let l = Infinity, r = -Infinity, b = Infinity, t = -Infinity
      for (const p of points) {
        const d = p.clone().sub(target)
        const depth = Math.max(0.1, dist - d.dot(toward))
        const x = d.dot(right) / depth, y = d.dot(up) / depth + drop
        l = Math.min(l, x); r = Math.max(r, x); b = Math.min(b, y); t = Math.max(t, y)
      }
      target.addScaledVector(right, ((l + r) / 2) * dist).addScaledVector(up, ((b + t) / 2) * dist)
      dist = clamp(dist * Math.max((r - l) / 2 / tx, (t - b) / 2 / ty), closest, 16)
    }
    return { target, dist }
  }

  tick(dt: number, calm: boolean) {
    const { goal } = this
    if (!goal) return
    const k = calm ? 1 : 1 - Math.exp(-7 * dt)
    let left = 0
    const ease = (now: number, to: number | undefined) => {
      if (to === undefined) return now
      left = Math.max(left, Math.abs(to - now) * (1 - k))
      return now + (to - now) * k
    }
    this.az = ease(this.az, goal.az)
    this.el = ease(this.el, goal.el)
    this.dist = ease(this.dist, goal.dist)
    if (goal.target) {
      left = Math.max(left, this.target.distanceTo(goal.target) * (1 - k))
      this.target.lerp(goal.target, k)
    }
    if (left < 0.003) this.goal = null
    this.apply()
  }

  apply() {
    const { az, el, dist, target, camera } = this
    camera.position.set(
      target.x + dist * Math.sin(az) * Math.cos(el),
      Math.max(0.05, target.y + dist * Math.sin(el)),
      target.z + dist * Math.cos(az) * Math.cos(el),
    )
    camera.lookAt(target)
    camera.updateMatrixWorld()
  }
}
