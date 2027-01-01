import * as THREE from 'three'

const HOME = { az: 0.3, el: 0.3, target: new THREE.Vector3(0.05, 0.54, 0.35) }
/** Roughly what must be in view at the start: bike plus parts on the floor. */
const WIDTH = 1.92
const HEIGHT = 1.9

const clamp = THREE.MathUtils.clamp

/** Rotate, pan and zoom around a point. Azimuth 0 looks at the drive side. */
export class CameraRig {
  az = HOME.az
  el = HOME.el
  zoom = 1
  target = HOME.target.clone()
  private fit = 4
  private goal: { az: number } | null = null

  constructor(readonly camera: THREE.PerspectiveCamera) {}

  get dist() { return this.fit / this.zoom }
  get busy() { return this.goal !== null }

  resize(aspect: number) {
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2)
    this.fit = Math.max(WIDTH / 2 / (tan * aspect), HEIGHT / 2 / tan) + 0.55
    this.apply()
  }

  home() {
    this.goal = null
    this.az = HOME.az
    this.el = HOME.el
    this.zoom = 1
    this.target.copy(HOME.target)
    this.apply()
  }

  rotate(dx: number, dy: number, size: number) {
    this.goal = null
    this.az -= (dx / size) * Math.PI * 1.3
    this.el = clamp(this.el + (dy / size) * Math.PI * 1.1, 0.03, 1.45)
    this.apply()
  }

  zoomBy(k: number) {
    this.zoom = clamp(this.zoom * k, 0.7, 6)
    this.apply()
  }

  /** Move with the fingers: `perPx` is metres per pixel at the target. */
  pan(dx: number, dy: number, perPx: number) {
    const e = this.camera.matrixWorld.elements
    this.target.x = clamp(this.target.x - (e[0] * dx - e[4] * dy) * perPx, -1, 1)
    this.target.y = clamp(this.target.y - (e[1] * dx - e[5] * dy) * perPx, 0, 1.4)
    this.target.z = clamp(this.target.z - (e[2] * dx - e[6] * dy) * perPx, -1, 1.5)
    this.apply()
  }

  /** Swing round smoothly to an azimuth, the short way. */
  swingTo(az: number) {
    const turn = Math.PI * 2
    const d = ((((az - this.az) % turn) + turn * 1.5) % turn) - Math.PI
    this.goal = { az: this.az + d }
  }

  tick(dt: number, calm: boolean) {
    if (!this.goal) return
    const d = this.goal.az - this.az
    if (calm || Math.abs(d) < 0.004) {
      this.az = this.goal.az
      this.goal = null
    } else this.az += d * (1 - Math.exp(-7 * dt))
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
