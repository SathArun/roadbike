import * as THREE from 'three'
import { BB, COGS, JOCKEY, REAR_AXLE, RINGS, cogZ, gearRadius, sub } from '../geometry'
import { COLOURS, type Solid } from './shapes'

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

/** The cog the chain normally sits on. */
export const COG = 5
/** How far the derailleur's arm can swing, in radians. */
export const CAGE_LIMITS: [number, number] = [-1.35, 1.4]
/** The chain always has this many links. */
export const LINKS = 108

export interface Path { total: number; /** Point this far along the chain. */ at: (d: number) => THREE.Vector3 }

/** The chain's line round the gears, for any pair of gears and swing of the arm. */
export function chainPath(ringR: number, ringZ: number, cogR: number, cog: number, cage: number, slack = false): Path {
  const [ax, ay] = sub(REAR_AXLE, BB)
  const [gx, gy] = JOCKEY.guide
  const dx = JOCKEY.tension[0] - gx, dy = JOCKEY.tension[1] - gy
  const c = Math.cos(cage), s = Math.sin(cage)
  const points = belt([
    { x: 0, y: 0, r: ringR, s: 1 },
    slack ? { x: ax + 0.03, y: ay - 0.045, r: 0.012, s: 1 } : { x: ax, y: ay, r: cogR, s: 1 },
    { x: ax + gx, y: ay + gy, r: JOCKEY.r, s: -1 },
    { x: ax + gx + dx * c - dy * s, y: ay + gy + dx * s + dy * c, r: JOCKEY.r, s: 1 },
  ])
  const ends = [0]
  points.forEach(([x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length]
    ends.push(ends[i] + Math.hypot(nx - x, ny - y))
  })
  const total = ends[points.length]
  return {
    total,
    at: (d) => {
      d = ((d % total) + total) % total
      let low = 0, high = points.length - 1
      while (low < high) {
        const mid = (low + high + 1) >> 1
        if (ends[mid] <= d) low = mid
        else high = mid - 1
      }
      const [x, y] = points[low], [nx, ny] = points[(low + 1) % points.length]
      const k = ends[low + 1] > ends[low] ? (d - ends[low]) / (ends[low + 1] - ends[low]) : 0
      const px = x + (nx - x) * k
      // Runs from the chainring across to the line of the cog.
      return new THREE.Vector3(px, y + (ny - y) * k, THREE.MathUtils.lerp(ringZ, cogZ(cog), THREE.MathUtils.clamp(px / ax, 0, 1)))
    },
  }
}

const plateShape = () => new THREE.BoxGeometry(0.0155, 0.008, 0.001)
const rollerShape = () => new THREE.CylinderGeometry(0.0036, 0.0036, 0.0036, 8).rotateX(Math.PI / 2)

/** The link that opens to take the chain off. It is on the lower run, and a different colour. */
const quickLink = (links: number) => links - 15
export function quickLinkAt(slack: boolean) {
  const path = stillPath(slack), links = linkCount(path, slack)
  return path.at(((quickLink(links) + 0.5) / links) * path.total)
}

/** Calls back with the place of every side plate and roller. `travel` is how far the chain has run. */
function eachLink(path: Path, travel: number, links: number, plate: (m: THREE.Matrix4, i: number) => void, roller: (m: THREE.Matrix4, i: number) => void) {
  const pitch = path.total / links
  const m = new THREE.Matrix4()
  // The chain runs towards the chainring along the top, against the order of the path.
  let a = path.at(-travel)
  for (let i = 0; i < links; i++) {
    const b = path.at((i + 1) * pitch - travel)
    const turn = Math.atan2(b.y - a.y, b.x - a.x)
    const half = i % 2 ? 0.0028 : 0.002
    for (const s of [0, 1]) {
      m.makeRotationZ(turn).setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2 + (s ? half : -half))
      plate(m, i * 2 + s)
    }
    roller(m.makeTranslation(a.x, a.y, a.z), i)
    a = b
  }
}

const stillPath = (slack: boolean) => chainPath(gearRadius(RINGS.big.teeth), RINGS.big.z, gearRadius(COGS[COG]), COG, 0, slack)
const linkCount = (path: Path, slack: boolean) => (slack ? Math.round(path.total / 0.0254) * 2 : LINKS)

/** The still chain, as one shape. Slack is how it hangs with the rear wheel out. */
export function chainLinks(slack: boolean): Solid[] {
  const path = stillPath(slack), links = linkCount(path, slack)
  const solids: Solid[] = []
  eachLink(path, 0, links,
    (m, i) => solids.push({
      c: i >> 1 === quickLink(links) ? 'copper' : 'grey', g: plateShape().applyMatrix4(m),
      // Only its outer plate lifts away.
      piece: i === quickLink(links) * 2 + 1 ? 'link' : undefined,
    }),
    (m) => solids.push({ c: 'metal', g: rollerShape().applyMatrix4(m) }))
  return solids
}

/** The same chain with links that can move. Hidden, and never touched, outside the demos. */
export function liveChain() {
  const make = (g: THREE.BufferGeometry, c: 'grey' | 'metal', n: number) => {
    const mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial(COLOURS[c]), n)
    mesh.castShadow = true
    mesh.frustumCulled = false
    mesh.raycast = () => {}
    return mesh
  }
  const plates = make(plateShape(), 'grey', LINKS * 2), rollers = make(rollerShape(), 'metal', LINKS)
  ;(plates.material as THREE.MeshStandardMaterial).color.set('#ffffff')
  for (let i = 0; i < LINKS * 2; i++) plates.setColorAt(i, new THREE.Color(COLOURS[i >> 1 === quickLink(LINKS) ? 'copper' : 'grey'].color))
  const group = new THREE.Group().add(plates, rollers)
  group.visible = false
  return {
    group,
    place(path: Path, travel: number) {
      eachLink(path, travel, LINKS, (m, i) => plates.setMatrixAt(i, m), (m, i) => rollers.setMatrixAt(i, m))
      plates.instanceMatrix.needsUpdate = rollers.instanceMatrix.needsUpdate = true
    },
  }
}
