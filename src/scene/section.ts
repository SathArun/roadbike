import * as THREE from 'three'
import { BB, COGS, CROWN, LIFT, REAR_AXLE, STEER_UP, cogZ, gearRadius, type V3 } from '../geometry'
import type { Cut, CutView, Motion } from './motion'
import { COLOURS, type Colour } from './shapes'

/**
 * Cutaways of the bearings. The real parts are drawn solid, so these are models of their own.
 * Everything is a ring about a line, with a slice taken out that can open to half way round.
 */
type Profile = [r: number, along: number][]
interface Ring { c: Colour; profile: Profile }
interface Balls { along: number; centre: number; r: number; turns: Turning; share: number }
type Turning = 'crank' | 'steer' | 'wheel' | 'drum'

const STEPS = 96
/** Each cutaway's line, and the way its slice faces. */
const PLACE: Record<Cut, { at: V3; along: V3; faces: V3 }> = {
  headset: { at: CROWN, along: STEER_UP, faces: [0, 0, 1] },
  bracket: { at: BB, along: [0, 0, 1], faces: [-Math.cos(0.25), Math.sin(0.25), 0] },
  hub: { at: REAR_AXLE, along: [0, 0, 1], faces: [-Math.cos(0.25), Math.sin(0.25), 0] },
}
const basis = (cut: Cut) => {
  const z = new THREE.Vector3(...PLACE[cut].along), x = new THREE.Vector3(...PLACE[cut].faces)
  return new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z).setPosition(...PLACE[cut].at)
}
/** A point on a cut face, in the bike's own space. `side` is 1 or -1 for the two faces. */
export const onCut = (cut: Cut, r: number, along: number, side: number, open: number): V3 => {
  const a = side * open * (Math.PI / 2)
  return new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), along).applyMatrix4(basis(cut)).toArray()
}

const block = (c: Colour, r0: number, r1: number, a: number, b: number): Ring => ({ c, profile: [[r0, a], [r1, a], [r1, b], [r0, b]] })

/** Two rings with a groove each, and the balls between them. */
function bearing(along: number, half: number, [in0, in1, out0, out1]: [number, number, number, number], turns: Turning, outerTurns = false) {
  const centre = (in1 + out0) / 2, r = (out0 - in1) / 2 + 0.0004, groove = r * 1.03
  const inner: Profile = [[in0, along + half], [in0, along - half]], outer: Profile = [[out1, along - half], [out1, along + half]]
  const inSide: Profile = [], outSide: Profile = []
  for (let i = 0; i <= 16; i++) {
    const d = -half + (i / 16) * half * 2
    const deep = d * d < groove * groove ? Math.sqrt(groove * groove - d * d) : 0
    inSide.push([Math.min(in1, centre - deep), along + d])
    outSide.push([Math.max(out0, centre + deep), along + d])
  }
  const rings: Ring[] = [{ c: 'metal', profile: [...inner, ...inSide] }, { c: 'metal', profile: [...outer, ...outSide.reverse()] }]
  // Balls roll, so they go round at about half the speed of the ring that turns.
  const balls: Balls = { along, centre, r, turns, share: (outerTurns ? out0 : in1) / (in1 + out0) }
  return { rings, balls }
}

const steering = [bearing(0.0045, 0.0044, [0.0146, 0.0178, 0.0228, 0.0265], 'steer'), bearing(0.1445, 0.0044, [0.0146, 0.0178, 0.0228, 0.0265], 'steer')]
const pedalling = [-1, 1].map((s) => bearing(s * 0.0443, 0.0032, [0.0123, 0.0145, 0.0191, 0.0213], 'crank'))
const hubs = [
  bearing(-0.0345, 0.0034, [0.0099, 0.0118, 0.0156, 0.0178], 'wheel', true), bearing(0.0005, 0.0034, [0.0099, 0.0118, 0.0156, 0.0178], 'wheel', true),
  bearing(0.0265, 0.0028, [0.0099, 0.0114, 0.0144, 0.0157], 'drum', true), bearing(0.0535, 0.0028, [0.0099, 0.0114, 0.0144, 0.0157], 'drum', true),
]

const PARTS: Record<Cut, { rings: Ring[]; balls: Balls[] }> = {
  headset: {
    rings: [
      // The fork: its crown, and the hollow tube that runs up through the frame.
      { c: 'blue', profile: [[0.0143, -0.02], [0.0255, -0.02], [0.0268, -0.0004], [0.0143, -0.0004]] },
      block('dark', 0.0113, 0.0143, -0.02, 0.19),
      // The frame's head tube.
      { c: 'blue', profile: [[0.0212, 0.0093], [0.0275, 0.0093], [0.0257, 0.1397], [0.0212, 0.1397]] },
      block('grey', 0.0144, 0.019, 0.1492, 0.1562), block('black', 0.0144, 0.0205, 0.1566, 0.193),
      // Top cap, its bolt, and the plug the bolt pulls on.
      { c: 'red', profile: [[0.0036, 0.1936], [0.0185, 0.1936], [0.0172, 0.199], [0.0036, 0.199]] },
      block('grey', 0.0036, 0.0112, 0.147, 0.175), block('metal', 0, 0.0035, 0.143, 0.2), block('metal', 0, 0.0062, 0.1992, 0.2032),
      ...steering.flatMap((b) => b.rings),
    ],
    balls: steering.map((b) => b.balls),
  },
  bracket: {
    rings: [
      block('blue', 0.0196, 0.027, -0.04, 0.04), block('dark', 0.0146, 0.0158, -0.0405, 0.0405),
      ...[-1, 1].flatMap((s): Ring[] => [
        // A cup screws into each side of the frame and holds a bearing just outside it.
        { c: 'grey', profile: ([[0.0178, 0.026], [0.0195, 0.026], [0.0195, 0.0403], [0.0245, 0.0403], [0.0245, 0.0484], [0.0214, 0.0484], [0.0214, 0.0408], [0.0178, 0.0408]] as Profile).map(([r, a]) => [r, a * s]) },
        block('red', 0.0125, 0.0212, s * 0.0478, s * 0.0484),
      ]),
      ...pedalling.flatMap((b) => b.rings),
    ],
    balls: pedalling.map((b) => b.balls),
  },
  hub: {
    rings: [
      block('dark', 0.0078, 0.0097, -0.066, 0.066),
      // The hub's shell, with a flange for the spokes at each end, and the toothed ring fixed inside it.
      { c: 'black', profile: [
        [0.0179, -0.0395], [0.0205, -0.0395], [0.0205, -0.038], [0.027, -0.038], [0.027, -0.034], [0.0205, -0.034], [0.0205, -0.029], [0.0158, -0.026], [0.0158, -0.008], [0.0222, -0.005],
        [0.0222, 0.012], [0.027, 0.012], [0.027, 0.016], [0.0222, 0.016], [0.0222, 0.0196], [0.0192, 0.0196], [0.0192, 0.0042], [0.0179, 0.0042], [0.0179, -0.003], [0.0132, -0.0062], [0.0132, -0.028], [0.0179, -0.031],
      ] },
      block('grey', 0.0166, 0.0191, 0.0055, 0.0185),
      // The drum the gears slide on to. Its inner end carries the catches.
      { c: 'copper', profile: [[0.0104, 0.0055], [0.0138, 0.0055], [0.0138, 0.0203], [0.0172, 0.0203], [0.0172, 0.0605], [0.0158, 0.0605], [0.0158, 0.022], [0.0104, 0.022]] },
      block('red', 0.0122, 0.0195, 0.0618, 0.0653),
      ...COGS.map((teeth, i) => block(i % 2 ? 'grey' : 'metal', 0.0176, gearRadius(teeth) + 0.002, cogZ(i) - 0.00085, cogZ(i) + 0.00085)),
      ...COGS.slice(1).map((_, i) => block('dark', 0.0176, 0.0196, cogZ(i) - 0.0026, cogZ(i) - 0.001)),
      ...hubs.flatMap((b) => b.rings),
    ],
    balls: hubs.map((b) => b.balls),
  },
}

/** Ring profiles swept right round, in order, so part of the way round can be left undrawn. */
function sweep(profiles: Profile[]) {
  const position: number[] = [], normal: number[] = []
  const edges = profiles.flatMap((p) => p.map((a, i) => [a, p[(i + 1) % p.length]] as const))
  for (let s = 0; s < STEPS; s++) {
    const angles = [s, s + 1].map((k) => (k / STEPS) * Math.PI * 2)
    const [[c0, s0], [c1, s1]] = angles.map((a) => [Math.cos(a), Math.sin(a)])
    for (const [[r, a], [q, b]] of edges) {
      const len = Math.hypot(q - r, b - a) || 1
      const nr = (b - a) / len, na = (r - q) / len
      for (const [rr, aa, c, k] of [[r, a, c0, s0], [r, a, c1, s1], [q, b, c0, s0], [r, a, c1, s1], [q, b, c1, s1], [q, b, c0, s0]]) {
        position.push(rr * c, rr * k, aa)
        normal.push(nr * c, nr * k, na)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  return { g, each: edges.length * 6 }
}
const area = (p: Profile) => p.reduce((sum, [r, a], i) => { const [q, b] = p[(i + 1) % p.length]; return sum + r * b - q * a }, 0)

/** Drawn after the faded bike, so that nothing see-through hangs in front of them. */
const paint = (c: Colour, face = false) => {
  const m = new THREE.MeshStandardMaterial({ ...COLOURS[c], transparent: true, side: face ? THREE.DoubleSide : THREE.FrontSide })
  // Cut faces are paler, as if freshly sawn.
  if (face) { m.color.lerp(new THREE.Color('#ffffff'), c === 'metal' || c === 'white' ? 0.5 : 0.34); m.metalness = 0; m.roughness = 0.8 }
  return m
}
const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => {
  const o = new THREE.Mesh(g, m)
  o.renderOrder = 5
  o.raycast = () => {}
  return o
}
const rod = (c: Colour, r: number, a: number, b: number) => mesh(new THREE.CylinderGeometry(r, r, b - a, 40).rotateX(Math.PI / 2).translate(0, 0, (a + b) / 2), paint(c))

function build(cut: Cut) {
  const { rings, balls } = PARTS[cut]
  const group = new THREE.Group()
  const bodies: { o: THREE.Mesh; each: number }[] = [], faces: THREE.Mesh[][] = [[], []]
  for (const c of new Set(rings.map((r) => r.c))) {
    const profiles = rings.filter((r) => r.c === c).map((r) => (area(r.profile) < 0 ? [...r.profile].reverse() as Profile : r.profile))
    const { g, each } = sweep(profiles)
    const o = mesh(g, paint(c))
    bodies.push({ o, each })
    const flat = new THREE.ShapeGeometry(profiles.map((p) => new THREE.Shape(p.map(([r, a]) => new THREE.Vector2(r, a))))).rotateX(Math.PI / 2)
    const m = paint(c, true)
    for (const side of faces) side.push(mesh(flat, m))
  }
  group.add(...bodies.map((b) => b.o), ...faces.flat())
  const steel = paint('metal'), blue = paint('blue')
  const sets = balls.map((b) => {
    const set = new THREE.Group()
    const n = Math.floor((Math.PI * 2 * b.centre) / (b.r * 2.25)), shape = new THREE.SphereGeometry(b.r, 20, 14)
    for (let i = 0; i < n; i++) {
      // One stands out, so you can follow it round.
      const o = mesh(shape, i ? steel : blue), a = (i / n) * Math.PI * 2
      o.position.set(Math.cos(a) * b.centre, Math.sin(a) * b.centre, b.along)
      set.add(o)
    }
    group.add(set)
    return { set, turns: b.turns, share: b.share }
  })
  // Round things look the same however they are turned, so stripes show that these do.
  const marks = new THREE.Group()
  const stripe = (c: Colour, r: number, angle: number, a: number, b: number) => {
    const o = mesh(new THREE.BoxGeometry(0.0004, 0.0018, b - a), paint(c))
    o.position.set(r * Math.cos(angle), r * Math.sin(angle), (a + b) / 2)
    o.rotation.z = angle
    marks.add(o)
  }
  if (cut === 'bracket') for (let i = 0; i < 4; i++) stripe('dark', 0.012, (i * Math.PI) / 2, -0.0745, 0.0745)
  if (cut === 'headset') for (const side of [-1, 0, 1]) stripe('copper', 0.0112, Math.PI + side * 0.75, -0.02, 0.146)
  group.add(marks)
  sets.push({ set: marks, turns: cut === 'headset' ? 'steer' : 'crank', share: 1 })
  // The middle is left whole.
  if (cut === 'bracket') group.add(rod('metal', 0.012, -0.0745, 0.0745))
  if (cut === 'hub') group.add(rod('red', 0.0075, -0.083, 0.09))
  group.applyMatrix4(basis(cut))
  return { group, bodies, faces, sets }
}

// --- the freehub's catches, seen from the gear side ---
/** Clicks in one turn of the wheel. */
export const TEETH = 24
const PITCH = (Math.PI * 2) / TEETH
const DEEP = 0.0187, SHALLOW = 0.0165, PIVOT = new THREE.Vector2(0.0122, 0).rotateAround(new THREE.Vector2(), 0.47)

function buildCatches() {
  const group = new THREE.Group(), ring = new THREE.Group(), drum = new THREE.Group()
  const extrude = (c: Colour, s: THREE.Shape, a: number, b: number) =>
    mesh(new THREE.ExtrudeGeometry(s, { depth: b - a, bevelEnabled: false, curveSegments: 40 }).translate(0, 0, a), paint(c))
  const round = (r: number) => new THREE.Shape().absarc(0, 0, r, 0, Math.PI * 2, false)
  // Forwards is clockwise from here. The steep side of each tooth is the one a catch pushes on.
  const teeth = Array.from({ length: TEETH }, (_, i) => [[DEEP, 0], [SHALLOW, 0.97]].map(([r, k]) => new THREE.Vector2(r, 0).rotateAround(new THREE.Vector2(), (i + k) * PITCH))).flat()
  const toothed = round(0.0212)
  toothed.holes.push(new THREE.Path(teeth))
  const shell = round(0.0235)
  shell.holes.push(new THREE.Path().absarc(0, 0, 0.0212, 0, Math.PI * 2, true))
  const flange = round(0.027)
  flange.holes.push(new THREE.Path().absarc(0, 0, 0.0212, 0, Math.PI * 2, true))
  for (let i = 0; i < 12; i++) flange.holes.push(new THREE.Path().absarc(Math.cos((i / 12) * Math.PI * 2) * 0.0252, Math.sin((i / 12) * Math.PI * 2) * 0.0252, 0.0008, 0, Math.PI * 2, true))
  // Dark behind, so that the teeth stand out.
  ring.add(rod('black', 0.0213, 0.005, 0.0058), extrude('metal', toothed, 0.006, 0.0165), extrude('black', shell, 0.006, 0.0165), extrude('dark', flange, 0.009, 0.013))

  const body = new THREE.Shape()
  // The drum has a pocket for each catch to fold into.
  for (let i = 0; i <= 120; i++) {
    const a = (i / 120) * Math.PI * 2, near = ((a + 0.1) % ((Math.PI * 2) / 3))
    const r = near < 0.74 ? 0.0112 : 0.0152
    if (i) body.lineTo(Math.cos(a) * r, Math.sin(a) * r)
    else body.moveTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  body.holes.push(new THREE.Path().absarc(0, 0, 0.0098, 0, Math.PI * 2, true))
  drum.add(extrude('copper', body, 0.006, 0.0155))
  const tip = new THREE.Vector2(DEEP - 0.0002, 0).sub(PIVOT)
  const across = new THREE.Vector2(-tip.y, tip.x).normalize()
  const [p, t] = [new THREE.Vector2(), tip]
  const shape = new THREE.Shape([
    p.clone().addScaledVector(across, -0.0012), t.clone().addScaledVector(across, -0.0024), t, p.clone().addScaledVector(across, 0.0016), p.clone().addScaledVector(tip, -0.2),
  ])
  const catches = [0, 1, 2].map((i) => {
    const arm = new THREE.Group().add(extrude('blue', shape, 0.0065, 0.016), mesh(new THREE.CylinderGeometry(0.0009, 0.0009, 0.0104, 16).rotateX(Math.PI / 2).translate(0, 0, 0.0112), paint('metal')))
    arm.position.set(PIVOT.x, PIVOT.y, 0)
    const at = new THREE.Group().add(arm)
    at.rotation.z = (i / 3) * Math.PI * 2
    drum.add(at)
    return arm
  })
  // How far a catch turns about its pivot to clear the tops of the teeth.
  let fold = 0
  const sign = tip.clone().rotateAround(new THREE.Vector2(), 0.1).add(PIVOT).length() < DEEP ? 1 : -1
  while (fold < 0.6 && tip.clone().rotateAround(new THREE.Vector2(), fold * sign).add(PIVOT).length() > SHALLOW - 0.0002) fold += 0.005
  group.add(ring, drum, rod('dark', 0.0097, 0.004, 0.017), rod('red', 0.0075, 0.004, 0.0195))
  group.position.set(...PLACE.hub.at)
  return { group, ring, drum, catches, fold: fold * sign }
}

/** The middle of whichever catch is nearest the left, which is where its name is. */
let drumAt = 0
export const catchAt = (): V3 => {
  const third = (Math.PI * 2) / 3, want = 2.5, from = drumAt + 0.2
  const a = from + Math.round((want - from) / third) * third
  return [REAR_AXLE[0] + Math.cos(a) * 0.0145, REAR_AXLE[1] + Math.sin(a) * 0.0145, 0.016]
}

export class Sections {
  readonly group = new THREE.Group()
  private made = new Map<Cut, ReturnType<typeof build>>()
  private clicker: ReturnType<typeof buildCatches> | null = null
  /** How far the drum has moved on to take up the play before its catches grip. */
  private lead = 0

  constructor() { this.group.position.y = LIFT }

  /** Called once for every picture. They are only made when first asked for. */
  update(cut: Cut | null, view: CutView, motion: Motion, dt: number, calm: boolean) {
    const clicking = cut === 'hub' && view === 'hub-catches'
    if (cut && !clicking && !this.made.has(cut)) { const m = build(cut); this.made.set(cut, m); this.group.add(m.group) }
    if (clicking && !this.clicker) { this.clicker = buildCatches(); this.group.add(this.clicker.group) }
    for (const [id, m] of this.made) m.group.visible = id === cut && !clicking
    if (this.clicker) this.clicker.group.visible = clicking
    const turn: Record<Turning, number> = { crank: -motion.angle.crank, steer: motion.steer, wheel: -motion.angle.wheel, drum: -motion.angle.cassette }
    if (cut && !clicking) {
      const { bodies, faces, sets } = this.made.get(cut)!
      const skip = Math.round((motion.open * STEPS) / 4)
      for (const { o, each } of bodies) o.geometry.setDrawRange(skip * each, (STEPS - skip * 2) * each)
      faces.forEach((side, i) => side.forEach((o) => { o.visible = skip > 0; o.rotation.z = ((i ? -1 : 1) * skip * Math.PI * 2) / STEPS }))
      for (const { set, turns, share } of sets) set.rotation.z = turn[turns] * share
    }
    if (clicking) {
      const { ring, drum, catches, fold } = this.clicker!
      const play = () => THREE.MathUtils.euclideanModulo(motion.angle.wheel - motion.angle.cassette - this.lead + 1e-6, PITCH)
      if (motion.speed.wheel <= motion.speed.cassette) this.lead += calm ? play() : Math.min(play(), dt * 1.5)
      const slid = play() / PITCH
      ring.rotation.z = turn.wheel
      drum.rotation.z = drumAt = turn.drum - this.lead
      for (const arm of catches) arm.rotation.z = fold * (slid > 0.999 ? 0 : slid)
    }
  }
}
