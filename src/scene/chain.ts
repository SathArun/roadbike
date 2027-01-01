import * as THREE from 'three'
import { BB, COGS, JOCKEY, REAR_AXLE, RINGS, cogZ, gearRadius, sub } from '../geometry'
import type { Solid } from './shapes'

interface Wheel { x: number; y: number; r: number; /** +1 inside the loop, -1 pressing from outside. */ s: 1 | -1 }

/** Points along a belt pulled tight round the wheels, going anticlockwise. */
function belt(wheels: Wheel[]) {
  const n = wheels.length
  /** Direction from each wheel's centre towards the belt, on the run to the next wheel. */
  const out = wheels.map((a, i) => {
    const b = wheels[(i + 1) % n]
    const dx = b.x - a.x, dy = b.y - a.y
    const d = Math.hypot(dx, dy)
    const ux = dx / d, uy = dy / d
    const k = (a.r * a.s - b.r * b.s) / d
    const q = Math.sqrt(1 - k * k)
    return { x: ux * k + uy * q, y: uy * k - ux * q }
  })
  const points: [number, number][] = []
  wheels.forEach((w, i) => {
    const from = out[(i + n - 1) % n], to = out[i]
    let a = Math.atan2(from.y * w.s, from.x * w.s)
    let turn = Math.atan2(to.y * w.s, to.x * w.s) - a
    const full = Math.PI * 2
    turn = w.s > 0 ? ((turn % full) + full) % full : -(((-turn % full) + full) % full)
    const steps = Math.max(2, Math.ceil(Math.abs(turn) / 0.12))
    for (let j = 0; j <= steps; j++, a += turn / steps) points.push([w.x + w.r * Math.cos(a), w.y + w.r * Math.sin(a)])
  })
  return points
}

const COG = 5

/** Chain links around the gears. Slack is how it hangs with the rear wheel out. */
export function chainLinks(slack: boolean): Solid[] {
  const [ax, ay] = sub(REAR_AXLE, BB)
  const path = belt([
    { x: 0, y: 0, r: gearRadius(RINGS.big.teeth), s: 1 },
    slack ? { x: ax + 0.03, y: ay - 0.045, r: 0.012, s: 1 } : { x: ax, y: ay, r: gearRadius(COGS[COG]), s: 1 },
    { x: ax + JOCKEY.guide[0], y: ay + JOCKEY.guide[1], r: JOCKEY.r, s: -1 },
    { x: ax + JOCKEY.tension[0], y: ay + JOCKEY.tension[1], r: JOCKEY.r, s: 1 },
  ])
  const curve = path.map(([x, y]) => new THREE.Vector3(x, y, 0))
  const lengths = curve.map((p, i) => p.distanceTo(curve[(i + 1) % curve.length]))
  const total = lengths.reduce((a, b) => a + b)
  const links = Math.round(total / 0.0127 / 2) * 2
  const at = (d: number) => {
    d = ((d % total) + total) % total
    let i = 0
    while (d > lengths[i]) d -= lengths[i++]
    return curve[i].clone().lerp(curve[(i + 1) % curve.length], lengths[i] ? d / lengths[i] : 0)
  }
  const solids: Solid[] = []
  for (let i = 0; i < links; i++) {
    const a = at((i / links) * total), b = at(((i + 1) / links) * total)
    const m = a.clone().add(b).multiplyScalar(0.5)
    // Runs from the chainring across to the line of the cog.
    const z = THREE.MathUtils.lerp(RINGS.big.z, cogZ(COG), THREE.MathUtils.clamp(-m.x / -ax, 0, 1))
    const turn = Math.atan2(b.y - a.y, b.x - a.x)
    const half = i % 2 ? 0.0028 : 0.002
    for (const s of [-1, 1]) {
      solids.push({ c: 'grey', g: new THREE.BoxGeometry(0.0155, 0.008, 0.001).rotateZ(turn).translate(m.x, m.y, z + s * half) })
    }
    solids.push({ c: 'metal', g: new THREE.CylinderGeometry(0.0036, 0.0036, 0.0036, 8).rotateX(Math.PI / 2).translate(a.x, a.y, z) })
  }
  return solids
}
