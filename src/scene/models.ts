import * as THREE from 'three'
import {
  BB, COGS, CROWN, FRONT_AXLE, HEAD_TOP, JOCKEY, PEDAL_DIR, REAR_AXLE, RINGS, SEAT_TOP, SEAT_UP,
  STEER_UP, STEM_DIR, WHEEL_R, add, cogZ, gearRadius, mul, sub, type V3,
} from '../geometry'
import { PARTS, type PartId } from '../parts'
import { chainLinks } from './chain'
import { ball, box, collar, gear, hose, piece, plate, rod, spin, weld, type Solid } from './shapes'

const SIDES = [-1, 1] as const
const on = (a: V3, b: V3, t: number): V3 => add(a, mul(sub(b, a), t))
const z = (v: V3, dz: number): V3 => [v[0], v[1], dz]
const steer = (k: number) => mul(STEER_UP, k)
const seat = (k: number) => mul(SEAT_UP, k)

function frame(): Solid[] {
  const seatHigh = on(BB, SEAT_TOP, 0.94)
  const stayTop = on(BB, SEAT_TOP, 0.78)
  const low = add(CROWN, steer(0.009))
  return [
    rod('blue', BB, on(CROWN, HEAD_TOP, 0.3), 0.027, 0.024),
    rod('blue', seatHigh, on(CROWN, HEAD_TOP, 0.84), 0.015, 0.02),
    rod('blue', BB, SEAT_TOP, 0.02, 0.018),
    rod('blue', low, HEAD_TOP, 0.0275, 0.0255, 28),
    // Dark ends read as the holes that the fork, post and axle pass through.
    rod('black', add(CROWN, steer(0.0085)), add(HEAD_TOP, steer(0.0005)), 0.019),
    rod('black', on(BB, SEAT_TOP, 0.99), add(SEAT_TOP, seat(0.0005)), 0.0148),
    rod('blue', z(BB, -0.04), z(BB, 0.04), 0.027, 0.027, 28),
    rod('black', z(BB, -0.0405), z(BB, 0.0405), 0.019),
    ...SIDES.flatMap((s) => [
      rod('blue', z(BB, s * 0.03), z(REAR_AXLE, s * 0.074), 0.012, 0.008),
      rod('blue', z(stayTop, s * 0.016), z(REAR_AXLE, s * 0.074), 0.008, 0.007),
      collar('dark', z(REAR_AXLE, s * 0.069), z(REAR_AXLE, s * 0.08), 0.0078, 0.017),
    ]),
    // The tab that the rear derailleur hangs from.
    box('dark', add(REAR_AXLE, [0.002, -0.018, 0.075]), [0.016, 0.03, 0.007]),
  ]
}

function fork(): Solid[] {
  const tip = sub(FRONT_AXLE, CROWN)
  return [
    ...SIDES.flatMap((s) => [
      hose('blue', [[0, -0.014, s * 0.014], [0.016, -0.052, s * 0.036], [tip[0] * 0.5, tip[1] * 0.5, s * 0.05], [tip[0], tip[1], s * 0.061]], 0.0105, 30, 14),
      collar('dark', z(tip, s * 0.055), z(tip, s * 0.067), 0.0078, 0.016),
    ]),
    ball('blue', [0, -0.014, 0], 0.025),
    rod('blue', steer(-0.014), [0, 0, 0], 0.025, 0.0265, 24),
    rod('dark', [0, 0, 0], steer(0.19), 0.0143),
  ]
}

const bearing = (from: number): Solid[] => [
  collar('metal', steer(from), steer(from + 0.009), 0.0205, 0.0265),
  collar('dark', steer(from + 0.0012), steer(from + 0.0078), 0.0185, 0.0205),
  collar('metal', steer(from), steer(from + 0.009), 0.0146, 0.0185),
]

const stem = (): Solid[] => [
  collar('black', steer(-0.018), steer(0.018), 0.0144, 0.0205),
  collar('grey', steer(-0.026), steer(-0.019), 0.0144, 0.019),
  rod('black', mul(STEM_DIR, 0.016), mul(STEM_DIR, 0.088), 0.016, 0.0145),
  collar('black', add(mul(STEM_DIR, 0.1), [0, 0, -0.022]), add(mul(STEM_DIR, 0.1), [0, 0, 0.022]), 0.0162, 0.0215),
  ...SIDES.flatMap((s) => [
    ball('metal', add(mul(STEM_DIR, 0.117), [-0.003, 0.014, s * 0.014]), 0.0032),
    ball('metal', add(mul(STEM_DIR, 0.117), [0.002, -0.014, s * 0.014]), 0.0032),
  ]),
]

const topCap = (): Solid[] => [
  rod('red', steer(-0.002), steer(0.003), 0.0185, 0.017, 28),
  rod('black', steer(0.003), steer(0.0042), 0.005),
  rod('metal', steer(-0.05), steer(-0.002), 0.0035),
  rod('grey', steer(-0.05), steer(-0.02), 0.0118),
]

const BAR: V3[] = [
  [0, 0, 0], [0, 0, 0.07], [0.002, 0, 0.16], [0.018, 0, 0.196], [0.06, -0.003, 0.209], [0.088, -0.026, 0.212],
  [0.084, -0.075, 0.214], [0.045, -0.118, 0.217], [-0.01, -0.13, 0.219], [-0.055, -0.13, 0.22],
]
const flip = (s: number) => ([x, y, zz]: V3): V3 => [x, y, zz * s]
const handlebar = (): Solid[] => [
  rod('dark', [0, 0, -0.05], [0, 0, 0.05], 0.0159),
  ...SIDES.map((s) => hose('dark', BAR.map(flip(s)), 0.0118, 60, 12)),
]
const tape = (): Solid[] => {
  const curve = new THREE.CatmullRomCurve3(BAR.map((p) => new THREE.Vector3(...p)))
  const wrap = Array.from({ length: 26 }, (_, i): V3 => curve.getPointAt(0.2 + (i / 25) * 0.795).toArray() as V3)
  return SIDES.flatMap((s) => [
    hose('white', wrap.map(flip(s)), 0.0152, 70, 12),
    rod('red', flip(s)(wrap[25]), add(flip(s)(wrap[25]), [-0.004, 0, 0]), 0.0155, 0.013),
  ])
}
const lever = (): Solid[] => [
  hose('black', [[-0.008, 0.008, 0], [0.022, 0.014, 0], [0.05, 0.022, 0], [0.066, 0.042, 0]], 0.0155, 24, 14),
  ball('black', [0.067, 0.043, 0], 0.0155),
  ball('black', [-0.008, 0.008, 0], 0.0155),
  ...piece('blade', [
    hose('grey', [[0.058, 0.016, 0], [0.074, -0.02, 0], [0.07, -0.065, 0], [0.084, -0.105, 0]], 0.0052, 24, 8),
    box('dark', [0.064, -0.028, 0], [0.007, 0.03, 0.013], 0.12),
  ]),
]

const axle = (half: number): Solid[] => [
  rod('red', [0, 0, -half], [0, 0, half], 0.0075),
  rod('red', [0, 0, half], [0, 0, half + 0.009], 0.0115),
  rod('red', [0, 0, -half - 0.012], [0, 0, -half], 0.017),
  box('red', [0, 0.026, -half - 0.009], [0.016, 0.06, 0.009]),
]

/** Hub, spokes and rim. `left` and `right` are where the spokes meet the hub. */
function wheel(half: number, left: number, right: number): Solid[] {
  const n = 24
  const spokes = Array.from({ length: n }, (_, i) => {
    const at = (i / n) * Math.PI * 2
    const lean = at + (i % 4 < 2 ? 1 : -1) * 1.1
    return rod('grey', [Math.cos(lean) * 0.023, Math.sin(lean) * 0.023, i % 2 ? right : left], [Math.cos(at) * 0.275, Math.sin(at) * 0.275, 0], 0.0015, 0.0015, 5)
  })
  return [
    spin('dark', [[0.272, 0], [0.285, 0.0105], [0.304, 0.0125], [0.313, 0.0118], [0.313, 0.009], [0.308, 0.006], [0.308, -0.006], [0.313, -0.009], [0.313, -0.0118], [0.304, -0.0125], [0.285, -0.0105], [0.272, 0]]),
    collar('black', [0, 0, left - 0.004], [0, 0, right + 0.004], 0.0085, 0.0155),
    collar('dark', [0, 0, -half], [0, 0, half], 0.0079, 0.0115),
    ...[left, right].map((f) => collar('black', [0, 0, f - 0.002], [0, 0, f + 0.002], 0.015, 0.027)),
    ...spokes,
  ]
}

/** An open channel, so you can see that the tube sits inside. */
const tyre = (): Solid[] => {
  const arc = (r: number, flipped: boolean) => Array.from({ length: 19 }, (_, i): [number, number] => {
    const a = (flipped ? 1 : -1) * (-2.55 + (i / 18) * 5.1)
    return [WHEEL_R - 0.0145 + r * Math.cos(a), r * Math.sin(a)]
  })
  const outer = arc(0.0145, true), inner = arc(0.0118, false)
  // A label on each side, as real tyres have. It also shows how far the wheel has turned.
  const label: [number, number][] = [0.3262, 0.3178].flatMap((r, k) => Array.from({ length: 13 }, (_, i): [number, number] => {
    const a = Math.PI / 2 + (k ? 1 : -1) * (i / 12 - 0.5) * 0.42
    return [r * Math.cos(a), r * Math.sin(a)]
  }))
  return [spin('rubber', [...outer, ...inner, outer[0]], 80), ...SIDES.map((s) => plate('white', label, 0.0008, s * 0.0144))]
}
const tube = (): Solid[] => piece('air', [
  { c: 'pink', g: new THREE.TorusGeometry(0.3195, 0.0088, 12, 72) },
  rod('metal', [0, 0.25, 0], [0, 0.313, 0], 0.0032),
  rod('metal', [0, 0.246, 0], [0, 0.253, 0], 0.0022),
])

function rotor(): Solid[] {
  return [
    collar('metal', [0, 0, -0.0009], [0, 0, 0.0009], 0.0625, 0.08, 56),
    ...Array.from({ length: 6 }, (_, i) => {
      const a = (i / 6) * Math.PI * 2
      return rod('dark', [Math.cos(a) * 0.02, Math.sin(a) * 0.02, 0], [Math.cos(a + 0.45) * 0.065, Math.sin(a + 0.45) * 0.065, 0], 0.0032, 0.0025, 8)
    }),
    collar('dark', [0, 0, -0.004], [0, 0, 0.003], 0.0118, 0.022),
  ]
}

const freehub = (): Solid[] => [
  collar('copper', [0, 0, -0.019], [0, 0, 0.0195], 0.0118, 0.0155),
  ...Array.from({ length: 9 }, (_, i) => {
    const a = (i / 9) * Math.PI * 2
    return rod('copper', [Math.cos(a) * 0.0155, Math.sin(a) * 0.0155, -0.019], [Math.cos(a) * 0.0155, Math.sin(a) * 0.0155, 0.0195], 0.0016, 0.0016, 6)
  }),
]
const cassette = (): Solid[] => COGS.flatMap((teeth, i) => [
  gear(i % 2 ? 'grey' : 'metal', teeth, gearRadius(teeth), 0.0176, 0.0017, cogZ(i) - 0.04),
  collar('dark', [0, 0, cogZ(i) - 0.0418], [0, 0, cogZ(i) - 0.0392], 0.0176, 0.0192, 24),
])
const lockring = (): Solid[] => [
  collar('red', [0, 0, -0.0018], [0, 0, 0.0018], 0.0122, 0.0195),
  collar('red', [0, 0, -0.008], [0, 0, -0.0018], 0.0122, 0.0145),
]

const caliper = (turn: number): Solid[] => [
  ...SIDES.map((s) => box('dark', [0, 0, s * 0.0125], [0.036, 0.05, 0.013], turn)),
  box('dark', [-Math.cos(turn) * 0.014, -Math.sin(turn) * 0.014, 0], [0.01, 0.05, 0.026], turn),
  ...SIDES.map((s) => rod('grey', [0, 0, s * 0.018], [0, 0, s * 0.0215], 0.0115)),
  // The pistons that push the pads, hidden inside the body.
  ...SIDES.flatMap((s) => piece(s < 0 ? 'left' : 'right', [rod('metal', [0, 0, s * 0.0057], [0, 0, s * 0.0135], 0.0098)])),
]
/** Each pad is a steel plate with a face that wears away. */
const pads = (turn: number): Solid[] => SIDES.flatMap((s) => [
  ...piece(s < 0 ? 'left-face' : 'right-face', [box('copper', [0, 0, s * 0.0028], [0.022, 0.022, 0.0026], turn)]),
  ...piece(s < 0 ? 'left' : 'right', [box('metal', [0, 0, s * 0.0049], [0.026, 0.038, 0.0016], turn)]),
])

const bottomBracket = (): Solid[] => [
  ...SIDES.flatMap((s) => [
    collar('metal', [0, 0, s * 0.0405], [0, 0, s * 0.0475], 0.0155, 0.0245),
    collar('red', [0, 0, s * 0.0475], [0, 0, s * 0.0485], 0.0125, 0.0185),
    collar('grey', [0, 0, s * 0.026], [0, 0, s * 0.0405], 0.0155, 0.0185),
  ]),
  collar('dark', [0, 0, -0.027], [0, 0, 0.027], 0.013, 0.015),
]

/** A crank arm in its own plane, tapering from the axle to the pedal. */
function arm(dir: number, zz: number): Solid[] {
  const a = Math.atan2(PEDAL_DIR[1], PEDAL_DIR[0]) + (dir < 0 ? Math.PI : 0)
  const outline: [number, number][] = []
  for (let i = 0; i <= 12; i++) { const t = Math.PI / 2 + (i / 12) * Math.PI; outline.push([0.021 * Math.cos(t), 0.021 * Math.sin(t)]) }
  for (let i = 0; i <= 12; i++) { const t = -Math.PI / 2 + (i / 12) * Math.PI; outline.push([0.172 + 0.0135 * Math.cos(t), 0.0135 * Math.sin(t)]) }
  const s = plate('black', outline, 0.013, zz)
  s.g.rotateZ(a)
  return [s]
}
const rightCrank = (): Solid[] => [
  ...arm(1, 0.066),
  rod('metal', [0, 0, -0.07], [0, 0, 0.066], 0.012),
  rod('grey', [0, 0, 0.066], [0, 0, 0.0735], 0.016),
  ...[0.35, 1.9, 3.5, 5.05].map((a) => rod('black', [Math.cos(a) * 0.01, Math.sin(a) * 0.01, 0.057], [Math.cos(a) * 0.084, Math.sin(a) * 0.084, 0.0535], 0.0085, 0.006, 10)),
]
const leftCrank = (): Solid[] => [
  ...arm(-1, 0),
  collar('black', [0, 0, -0.0075], [0, 0, 0.0115], 0.0122, 0.0205),
  rod('red', [0, 0, -0.009], [0, 0, -0.0065], 0.0115),
]
const chainrings = (): Solid[] => {
  const { big, small } = RINGS
  return [
    gear('dark', big.teeth, gearRadius(big.teeth), 0.079, 0.0026, big.z),
    gear('metal', small.teeth, gearRadius(small.teeth), 0.056, 0.0024, small.z),
    ...[0.35, 1.9, 3.5, 5.05].map((a) => rod('metal', [Math.cos(a) * 0.0815, Math.sin(a) * 0.0815, big.z - 0.003], [Math.cos(a) * 0.0815, Math.sin(a) * 0.0815, big.z + 0.006], 0.004, 0.004, 10)),
    ...[0.35, 1.9, 3.5, 5.05].map((a) => rod('dark', [Math.cos(a) * 0.06, Math.sin(a) * 0.06, small.z], [Math.cos(a) * 0.082, Math.sin(a) * 0.082, big.z], 0.005, 0.005, 8)),
  ]
}
const pedal = (s: 1 | -1): Solid[] => [
  rod('metal', [0, 0, 0], [0, 0, s * 0.03], 0.0068),
  rod('dark', [0, 0, s * 0.02], [0, 0, s * 0.078], 0.0115),
  box('black', [0.004, 0, s * 0.05], [0.072, 0.013, 0.048]),
  box('red', [0.041, 0.001, s * 0.05], [0.008, 0.017, 0.03]),
  box('grey', [-0.034, 0.003, s * 0.05], [0.012, 0.019, 0.032]),
]

function frontDerailleur(): Solid[] {
  const cage = (zz: number, h: number) => {
    const pts: [number, number][] = []
    for (let i = 0; i <= 10; i++) { const a = 1.15 + (i / 10) * 0.8; pts.push([Math.cos(a) * 0.119, Math.sin(a) * 0.119 - 0.116]) }
    for (let i = 10; i >= 0; i--) { const a = 1.15 + (i / 10) * 0.8; pts.push([Math.cos(a) * (0.119 - h), Math.sin(a) * (0.119 - h) - 0.116]) }
    return plate('metal', pts, 0.0016, zz)
  }
  return [
    ...piece('cage', [cage(0.0105, 0.016), cage(-0.0085, 0.02), box('metal', [-0.038, -0.004, 0.001], [0.003, 0.012, 0.02], 0.4)]),
    box('black', [-0.014, 0.022, -0.01], [0.034, 0.03, 0.03]),
    box('dark', [-0.02, 0.03, -0.026], [0.018, 0.02, 0.014]),
  ]
}

function rearDerailleur(): Solid[] {
  const [gx, gy] = JOCKEY.guide, [tx, ty] = JOCKEY.tension
  const zz = cogZ(5)
  return [
    rod('black', [0.002, -0.032, 0.073], [0.002, -0.032, 0.088], 0.0125),
    ...piece('arm', [hose('black', [[0.002, -0.032, 0.083], [-0.014, -0.05, 0.08], [-0.012, -0.078, 0.07], [gx, gy, zz + 0.014]], 0.0125, 20, 12)]),
    box('dark', [-0.026, -0.052, 0.078], [0.018, 0.034, 0.026], 0.3),
    ...piece('cage', SIDES.map((s) => rod('dark', [gx, gy, zz + s * 0.0085], [tx, ty, zz + s * 0.0085], 0.0055, 0.0055, 8))),
    ...[[gx, gy], [tx, ty]].flatMap(([x, y], i) => {
      const g = gear('black', 11, 0.0195, 0.004, 0.0022, zz)
      g.g.translate(x, y, 0)
      return piece(i ? 'tension' : 'guide', [g, rod('metal', [x, y, zz - 0.011], [x, y, zz + 0.011], 0.0045)])
    }),
  ]
}

const seatpost = (): Solid[] => [
  rod('black', seat(-0.13), seat(0.18), 0.0145),
  rod('metal', add(seat(0.187), [0, 0, -0.026]), add(seat(0.187), [0, 0, 0.026]), 0.0135),
]
const seatClamp = (): Solid[] => [
  collar('dark', seat(-0.014), seat(0.003), 0.0185, 0.0235),
  rod('red', add(seat(-0.0055), [-0.023, 0, -0.011]), add(seat(-0.0055), [-0.023, 0, 0.011]), 0.0048),
]
function saddle(): Solid[] {
  const s = new THREE.Shape()
  s.moveTo(0.14, 0)
  s.bezierCurveTo(0.14, 0.022, 0.1, 0.018, 0.05, 0.022)
  s.bezierCurveTo(-0.02, 0.03, -0.05, 0.066, -0.1, 0.066)
  s.bezierCurveTo(-0.128, 0.066, -0.122, 0.02, -0.112, 0)
  s.bezierCurveTo(-0.122, -0.02, -0.128, -0.066, -0.1, -0.066)
  s.bezierCurveTo(-0.05, -0.066, -0.02, -0.03, 0.05, -0.022)
  s.bezierCurveTo(0.1, -0.018, 0.14, -0.022, 0.14, 0)
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelSize: 0.007, bevelThickness: 0.008, bevelSegments: 5, curveSegments: 16 })
  return [
    { c: 'black', g: g.rotateX(-Math.PI / 2).translate(0, 0.03, 0) },
    ...SIDES.map((k) => hose('metal', [[-0.095, 0.027, k * 0.026], [-0.055, 0.002, k * 0.021], [0, 0, k * 0.02], [0.05, 0.002, k * 0.019], [0.1, 0.027, k * 0.008]], 0.0038, 24, 8)),
  ]
}

const BUILD: Record<PartId, () => Solid[]> = {
  frame, fork, stem, handlebar, saddle, seatpost, freehub, cassette, lockring, chainrings,
  'lower-bearing': () => bearing(0), 'upper-bearing': () => bearing(0),
  'top-cap': topCap, 'bar-tape': tape, 'left-lever': lever, 'right-lever': lever,
  'front-axle': () => axle(0.068), 'rear-axle': () => axle(0.081),
  'front-wheel': () => wheel(0.05, -0.026, 0.028), 'rear-wheel': () => wheel(0.066, -0.036, 0.014),
  'front-tube': tube, 'rear-tube': tube, 'front-tyre': tyre, 'rear-tyre': tyre,
  'front-rotor': rotor, 'rear-rotor': rotor,
  'front-caliper': () => caliper(-0.25), 'rear-caliper': () => caliper(Math.PI - 1.2),
  'front-pads': () => pads(-0.25), 'rear-pads': () => pads(Math.PI - 1.2),
  'bottom-bracket': bottomBracket, 'right-crank': rightCrank, 'left-crank': leftCrank,
  'left-pedal': () => pedal(-1), 'right-pedal': () => pedal(1),
  'front-derailleur': frontDerailleur, 'rear-derailleur': rearDerailleur,
  chain: () => chainLinks(false), 'seat-clamp': seatClamp,
}

export interface Model { solids: Solid[]; box: THREE.Box3 }
const cache = new Map<PartId, Model>()

/** Shapes are drawn around the part's own pivot, in bike orientation. */
export function model(id: PartId): Model {
  let m = cache.get(id)
  if (!m) {
    const solids = weld(BUILD[id]())
    const box = new THREE.Box3()
    for (const { g } of solids) {
      g.computeBoundingBox()
      box.union(g.boundingBox!)
    }
    cache.set(id, (m = { solids, box }))
  }
  return m
}

const turned = new Map<string, THREE.Box3>()
/** Exact box around a part once turned to lie on the floor as `lying` does. */
export function turnedBox(id: PartId, lying: PartId): THREE.Box3 {
  const key = `${id} ${lying}`
  let b = turned.get(key)
  if (!b) {
    const turn = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...PARTS[lying].floor.rot))
    const v = new THREE.Vector3()
    b = new THREE.Box3()
    for (const { g } of model(id).solids) {
      const p = g.attributes.position
      for (let i = 0; i < p.count; i++) b.expandByPoint(v.fromBufferAttribute(p, i).applyMatrix4(turn))
    }
    turned.set(key, b)
  }
  return b
}

export const slackChain = () => weld(chainLinks(true))

/** Brake hoses, in bike coordinates. Shown only while both ends are in place. */
export function hoses(): { needs: PartId[]; solids: Solid[] }[] {
  const pivot = (id: PartId): V3 => { const p = PARTS[id]; return p.travelsWith ? add(pivot(p.travelsWith), p.mount) : p.mount }
  const leg = sub(FRONT_AXLE, CROWN)
  const bar = pivot('handlebar')
  const hood = (s: number): V3 => add(bar, [0.065, -0.006, s * 0.2])
  const headSide = add(CROWN, steer(0.1))
  return [
    {
      needs: ['left-lever', 'handlebar', 'stem', 'fork', 'front-caliper'],
      solids: weld([hose('black', [
        hood(-1), add(bar, [0.03, -0.02, -0.12]), add(bar, [0.045, -0.07, -0.05]), add(CROWN, [0.055, 0.03, -0.045]),
        add(CROWN, [leg[0] * 0.3 - 0.002, leg[1] * 0.3, -0.059]), add(CROWN, [leg[0] * 0.65 - 0.008, leg[1] * 0.65, -0.064]), add(pivot('front-caliper'), [-0.004, 0.026, -0.012]),
      ], 0.0026, 60, 7)]),
    },
    {
      needs: ['right-lever', 'handlebar', 'stem', 'rear-caliper'],
      solids: weld([
        hose('black', [hood(1), add(bar, [0.03, -0.02, 0.12]), add(bar, [0.05, -0.065, 0.06]), add(headSide, [0.045, -0.03, 0.034]), add(headSide, [-0.02, -0.055, 0.02])], 0.0026, 44, 7),
        hose('black', [add(REAR_AXLE, [0.16, -0.022, -0.052]), add(REAR_AXLE, [0.125, 0.008, -0.058]), add(pivot('rear-caliper'), [0.022, 0.012, -0.01])], 0.0026, 20, 7),
      ]),
    },
  ]
}
