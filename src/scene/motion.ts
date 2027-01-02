import * as THREE from 'three'
import { BB, COGS, CROWN, FRONT_AXLE, JOCKEY, REAR_AXLE, RINGS, STEER_UP, gearRadius, type V3 } from '../geometry'
import { PARTS, PART_IDS, type PartId } from '../parts'
import { CAGE_LIMITS, COG, chainPath } from './chain'

/** The "see it working" demos. */
export type Show = 'drive' | 'gears' | 'brake' | Cut
/** Bearings that can be cut open to look inside, and the places to look from. */
export type Cut = 'headset' | 'bracket' | 'hub'
export const VIEWS = {
  headset: { 'headset-top': 'Top', 'headset-bottom': 'Bottom', 'headset-both': 'Both' },
  bracket: { 'bracket-both': 'Both sides', 'bracket-close': 'Close up' },
  hub: { 'hub-both': 'Whole hub', 'hub-catches': 'Catches' },
} as const
export type CutView = { [C in Cut]: keyof (typeof VIEWS)[C] }[Cut]
export const isCut = (show: Show | null): show is Cut => show !== null && show in VIEWS
export const firstView = (cut: Cut) => Object.keys(VIEWS[cut])[0] as CutView
/** What the person is asking the bike to do. */
export interface Controls {
  show: Show | null
  pedalling: boolean
  /** Front gear: 1 is the big ring, 0 the small one. Rear gear: index into COGS. */
  ring: 0 | 1
  cog: number
  /** How far the brake lever is pulled, 0 to 1. */
  squeeze: number
  /** Goes up by one each time the front wheel is spun by hand. */
  spins: number
  /** How far a cutaway is opened, 0 to 1. */
  open: number
}

const TURN = Math.PI * 2
/** Slow enough to follow, and for the spokes not to seem to run backwards. */
const CADENCE = TURN * 0.25
const HAND_SPIN = TURN * 0.9
/** Share of the lever's pull that only closes the gap. After that it adds grip. */
export const BITE = 0.5

/** Parts that turn together, what they turn around, and how far they have turned. */
type Turner = 'crank' | 'cassette' | 'wheel' | 'front'
const AXIS: Record<Turner, V3> = { crank: BB, cassette: REAR_AXLE, wheel: REAR_AXLE, front: FRONT_AXLE }
const TURNS: Partial<Record<PartId, Turner>> = {
  'right-crank': 'crank', 'left-crank': 'crank', chainrings: 'crank', 'left-pedal': 'crank', 'right-pedal': 'crank',
  freehub: 'cassette', cassette: 'cassette', lockring: 'cassette',
  'rear-wheel': 'wheel', 'rear-tube': 'wheel', 'rear-tyre': 'wheel', 'rear-rotor': 'wheel',
  'front-wheel': 'front', 'front-tube': 'front', 'front-tyre': 'front', 'front-rotor': 'front',
}

/** Parts that stay solid in each demo. The rest fades. */
export const LIT: Record<Show, PartId[]> = {
  drive: ['right-crank', 'left-crank', 'chainrings', 'left-pedal', 'right-pedal', 'chain', 'freehub', 'cassette', 'lockring', 'rear-derailleur', 'rear-wheel', 'rear-tyre', 'rear-tube'],
  gears: ['right-crank', 'left-crank', 'chainrings', 'left-pedal', 'right-pedal', 'chain', 'cassette', 'lockring', 'rear-derailleur', 'front-derailleur'],
  brake: ['left-lever', 'front-pads', 'front-rotor'],
  headset: [], bracket: [], hub: [],
}
/** Parts whose place a cutaway takes. */
export const REPLACED: Record<Cut, PartId[]> = {
  headset: ['lower-bearing', 'upper-bearing', 'top-cap'], bracket: ['bottom-bracket'],
  hub: ['freehub', 'cassette', 'lockring', 'rear-axle'],
}
/** The cutaway that shows a part's inside, if there is one, and where to look. */
export function insideOf(id: PartId): CutView | null {
  if (id === 'upper-bearing' || id === 'top-cap') return 'headset-top'
  if (id === 'lower-bearing') return 'headset-bottom'
  if (id === 'bottom-bracket') return 'bracket-both'
  return id === 'freehub' ? 'hub-catches' : id === 'rear-wheel' ? 'hub-both' : null
}
export const cutOf = (view: CutView) => view.split('-')[0] as Cut
/** Everything that turns with the handlebar. */
const STEERED = new Set(PART_IDS.filter((id) => {
  for (let p: PartId | null = id; p; p = PARTS[p].travelsWith) if (p === 'fork') return true
  return false
}))

/** The demo that explains a part, if there is one. */
export function showFor(id: PartId): Show | null {
  if (/^(cassette|lockring|chainrings|.*derailleur)$/.test(id)) return 'gears'
  if (/(lever|caliper|pads|rotor)$/.test(id)) return 'brake'
  if (/^(chain|freehub|rear-wheel|bottom-bracket|.*crank|.*pedal)$/.test(id)) return 'drive'
  return null
}

const near = (v: number, goal: number, step: number) => (Math.abs(goal - v) <= step ? goal : v + Math.sign(goal - v) * step)
const mix = THREE.MathUtils.lerp
const ringR = (ring: number) => mix(gearRadius(RINGS.small.teeth), gearRadius(RINGS.big.teeth), ring)
const cogR = (cog: number) => {
  const i = Math.min(COGS.length - 2, Math.floor(cog))
  return mix(gearRadius(COGS[i]), gearRadius(COGS[i + 1]), cog - i)
}

const REST: Controls = { show: null, pedalling: false, ring: 1, cog: COG, squeeze: 0, spins: 0, open: 0 }

/**
 * How the moving parts drive one another: pedals pull the chain, the chain turns the
 * cassette, and the cassette turns the wheel unless the wheel is already faster.
 * Angles are in radians, forwards.
 */
export class Motion {
  /** Either a demo is on, or parts are still returning to where they were. */
  active = false
  readonly angle: Record<Turner, number> = { crank: 0, cassette: 0, wheel: 0, front: 0 }
  readonly speed: Record<Turner, number> = { crank: 0, cassette: 0, wheel: 0, front: 0 }
  /** Metres of chain that have gone round. */
  travel = 0
  ring = 1
  cog = COG
  squeeze = 0
  /** How far the pads are set apart for the demo, 0 to 1. The real gap is too small to see. */
  gap = 0
  /** How far a cutaway is open, and how far the handlebar is turned, in radians. */
  open = 0
  steer = 0
  private sway = 0
  /** Below 1 is slow motion. */
  pace = 1
  /** Swing of the derailleur's arm that keeps the chain tight. */
  cage = 0
  private controls = REST
  /** Chain pulled through by hand with the pedals going backwards, in metres. Null unless a repair is doing it. */
  private wound: number | null = null
  get winding() { return this.wound !== null }
  private returning: { t: number; from: Record<Turner, number>; travel: number } | null = null

  set(next: Controls) {
    const was = this.controls
    this.controls = next
    if (next.show) {
      this.active = true
      this.returning = null
      // Each cutaway starts closed, so you see it open.
      if (next.show !== was.show) { this.open = 0; this.sway = this.steer = 0 }
      if (next.show === 'brake' && next.spins !== was.spins) this.speed.front = HAND_SPIN
    } else if (this.active && !this.returning && !this.winding) this.rest()
  }

  /** Everything back to where it was. */
  private rest() {
    const back = (a: number) => a - Math.round(a / TURN) * TURN
    const { crank, cassette, wheel, front } = this.angle
    this.returning = { t: 0, from: { crank: back(crank), cassette: back(cassette), wheel: back(wheel), front: back(front) }, travel: this.travel % 0.0254 }
    this.speed.crank = this.speed.cassette = this.speed.wheel = this.speed.front = 0
  }

  /** Turn the pedals backwards until this much chain has gone round, or let go with null. The wheel stays still. */
  wind(metres: number | null) {
    if (metres === this.wound || (metres !== null && this.controls.show)) return
    this.wound = metres
    if (metres === null) { if (!this.controls.show) this.rest(); return }
    this.active = true
    this.returning = null
    for (const k of Object.keys(this.speed) as Turner[]) this.speed[k] = 0
    this.angle.crank = -metres / ringR(1)
    this.angle.cassette = -metres / cogR(COG)
    this.angle.wheel = this.angle.front = 0
    this.travel = -metres
  }
  /** Put everything back at once, because the chain is coming off. */
  halt() {
    if (!this.winding) return
    this.wind(null)
    if (this.returning) this.returning.t = 1
  }

  get busy() {
    const c = this.winding ? REST : this.controls
    return this.active && (this.returning !== null || c.pedalling || Object.values(this.speed).some((s) => s > 0)
      || this.ring !== c.ring || this.cog !== c.cog || this.squeeze !== c.squeeze || this.open !== (isCut(c.show) ? c.open : 0) || this.gap !== (c.show === 'brake' ? 1 : 0))
  }

  tick(dt: number, calm: boolean) {
    dt *= this.pace
    if (!this.active) return
    const c = this.returning || this.winding ? REST : this.controls
    const step = (secs: number) => (calm ? Infinity : dt / secs)
    const gears = this.ring + this.cog * 10
    this.ring = near(this.ring, c.ring, step(0.5))
    this.cog = near(this.cog, c.cog, step(0.4))
    this.squeeze = near(this.squeeze, c.squeeze, step(0.15))
    this.open = near(this.open, isCut(c.show) ? c.open : 0, step(0.9))
    this.gap = near(this.gap, c.show === 'brake' ? 1 : 0, step(0.4))

    if (this.returning) {
      const r = this.returning
      r.t = Math.min(1, r.t + step(0.5))
      const left = (1 - r.t) ** 2
      for (const k of Object.keys(r.from) as Turner[]) this.angle[k] = r.from[k] * left
      this.travel = r.travel * left
      this.steer *= left
      if (r.t === 1 && this.cog === COG && this.ring === 1 && this.squeeze === 0 && this.gap === 0 && this.open === 0) {
        this.returning = null
        this.active = false
      }
    } else if (!this.winding) {
      const { speed, angle } = this
      if (c.show === 'headset' && c.pedalling) this.steer = Math.sin((this.sway += dt * 1.5)) * 0.6
      speed.crank = near(speed.crank, c.pedalling && c.show !== 'headset' ? CADENCE : 0, dt * CADENCE * 2.5)
      speed.cassette = (speed.crank * ringR(this.ring)) / cogR(this.cog)
      // The freehub only grips one way: it can push the wheel, never hold it back.
      speed.wheel = Math.max(speed.cassette, speed.wheel - dt * 0.55, 0)
      const grip = Math.max(0, this.squeeze - BITE) / (1 - BITE)
      speed.front = Math.max(0, speed.front - dt * (0.12 + grip * 14))
      for (const k of Object.keys(angle) as Turner[]) angle[k] += speed[k] * dt
      this.travel += speed.crank * ringR(this.ring) * dt
    }
    if (gears !== this.ring + this.cog * 10) this.cage = this.tighten()
  }

  /** How far each front pad is from its resting place. Out to a gap you can see, then in to touch the disc. */
  get pad() { return this.gap * mix(0.0042, -0.0006, Math.min(1, this.squeeze / BITE)) }

  path() { return chainPath(ringR(this.ring), mix(RINGS.small.z, RINGS.big.z, this.ring), cogR(this.cog), this.cog, this.cage) }

  /** The chain can't stretch, so the arm swings until the chain is its usual length. */
  private tighten() {
    const length = chainPath(ringR(1), RINGS.big.z, cogR(COG), COG, 0).total
    let [low, high] = CAGE_LIMITS
    for (let i = 0; i < 22; i++) {
      const mid = (low + high) / 2
      const { total } = chainPath(ringR(this.ring), RINGS.big.z, cogR(this.cog), this.cog, mid)
      // Swinging forwards gives the gears more chain.
      if (total > length) low = mid
      else high = mid
    }
    const found = (low + high) / 2
    return Math.abs(found) < 1e-4 ? 0 : found
  }

  /** Turn a part that sits at `pos` on the finished bike. */
  turn(id: PartId, pos: THREE.Vector3, quat: THREE.Quaternion, lift: number) {
    if (!this.active) return
    if (this.steer && STEERED.has(id)) {
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...STEER_UP), this.steer)
      const crown = new THREE.Vector3(...CROWN)
      crown.y += lift
      pos.sub(crown).applyQuaternion(q).add(crown)
      quat.premultiply(q)
      return
    }
    const turner = TURNS[id]
    if (!turner) return
    const centre = new THREE.Vector3(...AXIS[turner]).setZ(0)
    centre.y += lift
    const q = new THREE.Quaternion().setFromAxisAngle(Z, -this.angle[turner])
    pos.sub(centre).applyQuaternion(q).add(centre)
    // A pedal stays level under the foot.
    if (!id.endsWith('pedal')) quat.copy(q)
  }

  /** Where the pieces that move inside a part are, in that part's own space. */
  pieces(): Record<string, THREE.Matrix4> {
    const move = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z)
    const about = ([x, y]: readonly [number, number], a: number, z = 0) => move(x, y, z).multiply(new THREE.Matrix4().makeRotationZ(a)).multiply(move(-x, -y, 0))
    const across = -0.0036 * (this.cog - COG)
    const cage = about(JOCKEY.guide, this.cage, across)
    // The body leans sideways between its fixed top and the moving arm.
    const lean = across / (-0.032 - JOCKEY.guide[1])
    const arm = new THREE.Matrix4().set(1, 0, 0, 0, 0, 1, 0, 0, 0, -lean, 1, -0.032 * lean, 0, 0, 0, 1)
    const roll = this.travel / JOCKEY.r
    const { pad } = this
    return {
      'rear-derailleur:arm': arm,
      'rear-derailleur:cage': cage,
      'rear-derailleur:guide': about(JOCKEY.guide, roll, across),
      'rear-derailleur:tension': cage.clone().multiply(about(JOCKEY.tension, -roll)),
      'front-derailleur:cage': move(0, 0, mix(RINGS.small.z, RINGS.big.z, this.ring) - RINGS.big.z),
      'left-lever:blade': blade(this.squeeze),
      'front-pads:left': move(0, 0, -pad), 'front-pads:right': move(0, 0, pad),
      'front-pads:left-face': move(0, 0, -pad), 'front-pads:right-face': move(0, 0, pad),
      'front-caliper:left': move(0, 0, -pad), 'front-caliper:right': move(0, 0, pad),
    }
  }
}
const Z = new THREE.Vector3(0, 0, 1)
/** A brake lever's blade, pulled this far towards the bar. */
export const blade = (pull: number) =>
  new THREE.Matrix4().makeTranslation(0.058, 0.016, 0).multiply(new THREE.Matrix4().makeRotationZ(-0.34 * pull)).multiply(new THREE.Matrix4().makeTranslation(-0.058, -0.016, 0))

/** Radius at which the chain pulls on the big ring. */
export const PULL_R = ringR(1)
/** How far one turn of the pedals takes the bike, in metres. */
export const metresPerTurn = (ring: 0 | 1, cog: number, wheel: number) =>
  ((ring ? RINGS.big.teeth : RINGS.small.teeth) / COGS[cog]) * TURN * wheel
