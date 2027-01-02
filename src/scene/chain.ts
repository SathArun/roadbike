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

/** Two round ends with a waist between them, reaching from one roller to the next. */
function plateShape() {
  const half = 0.00635, r = 0.0042, waist = 0.0026, turn = 0.75
  const s = new THREE.Shape()
  s.absarc(half, 0, r, -Math.PI + turn, Math.PI - turn)
  s.quadraticCurveTo(0, waist * 0.8, -half + r * Math.cos(turn), r * Math.sin(turn))
  s.absarc(-half, 0, r, turn, Math.PI * 2 - turn)
  s.quadraticCurveTo(0, -waist * 0.8, half - r * Math.cos(turn), -r * Math.sin(turn))
  return new THREE.ExtrudeGeometry(s, { depth: 0.0008, bevelEnabled: false, curveSegments: 7 }).translate(0, 0, -0.0004)
}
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

/** A brush, rag or bottle is held this far along the chain. The quick link starts just before it, so once round is easy to see. */
const TOOL = (() => {
  const path = stillPath(false)
  const d = ((quickLink(LINKS) + 0.5) / LINKS) * path.total + 0.045
  const a = path.at(d), b = path.at(d + 0.004)
  return { d, pos: a, angle: Math.atan2(b.y - a.y, b.x - a.x), total: path.total }
})()
export const toolAt = { pos: TOOL.pos, angle: TOOL.angle }
export const CHAIN_LENGTH = TOOL.total
/** How a link looks before cleaning, then after the brush, the rag, the oil and the last wipe. */
const LOOKS = ['#241a13', '#ffffff', '#a9adb6', '#2459e6', '#a9adb6']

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
  const looks = LOOKS.map((c) => new THREE.Color(c)), copper = new THREE.Color(COLOURS.copper.color)
  const white = new THREE.Color('#ffffff'), grey = new THREE.Color(COLOURS.grey.color)
  let painted: number | null | undefined
  ;(plates.material as THREE.MeshStandardMaterial).color.set('#ffffff')
  /** Colour each link by what it has been through after this many laps, or as new for null. */
  const paint = (laps: number | null) => {
    if (laps === painted) return
    painted = laps
    const pitch = TOOL.total / LINKS
    for (let i = 0; i < LINKS; i++) {
      // Share of a lap before this link reaches the tool.
      const wait = (TOOL.d / TOOL.total - ((i + 0.5) * pitch) / TOOL.total + 1) % 1
      const look = laps === null ? null : Math.min(LOOKS.length - 1, Math.max(0, Math.floor(laps - wait) + 1))
      const plate = i === quickLink(LINKS) ? copper : look === null ? grey : looks[look]
      plates.setColorAt(i * 2, plate)
      plates.setColorAt(i * 2 + 1, plate)
      rollers.setColorAt(i, look === null ? white : looks[look])
    }
    plates.instanceColor!.needsUpdate = rollers.instanceColor!.needsUpdate = true
  }
  paint(null)
  const group = new THREE.Group().add(plates, rollers)
  group.visible = false
  return {
    group,
    paint,
    place(path: Path, travel: number) {
      eachLink(path, travel, LINKS, (m, i) => plates.setMatrixAt(i, m), (m, i) => rollers.setMatrixAt(i, m))
      plates.instanceMatrix.needsUpdate = rollers.instanceMatrix.needsUpdate = true
    },
  }
}
