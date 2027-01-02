import * as THREE from 'three'
import { BB, REAR_AXLE, cogZ } from '../geometry'
import type { PartId } from '../parts'
import type { Side } from '../job'
import type { Look } from '../store'
import type { Cut, CutView } from './motion'
import { catchAt, onCut } from './section'
import { NEW_PADS, OPENS } from './repair'
import type { Rig } from './rig'

/** A close-up with names on it: a view of the brake demo, or a step of changing the pads. */
export type LabelSet = Look | CutView | `push-${Side}` | `compare-${Side}`

/** Names pinned to things in a close-up. */
interface Label {
  text: string
  /** Edge of the picture that the name sits against. */
  side: 'left' | 'right'
  part: PartId
  /** Point on the part, in its own space. `pad` is how far the pads have moved. */
  at: (pad: number, open: number) => [number, number, number]
}
/** A name on a cut face. `face` says which of the two. */
const cutAt = (cut: Cut, text: string, side: Label['side'], r: number, along: number, face: 1 | -1): Label =>
  ({ text, side, part: 'frame', at: (_, open) => onCut(cut, r, along, face, open) })
/** Changing the pads, seen from the caliper's open side. `s` is the side of the disc on the left of the picture. */
const pushing = (side: Side, s: 1 | -1): Label[] => {
  const x = Math.cos(OPENS[side]), y = Math.sin(OPENS[side])
  /** `out` towards the opening, `up` across it. */
  const at = (out: number, up: number, z: number): [number, number, number] => [x * out - y * up * (side === 'front' ? 1 : -1), y * out + x * up * (side === 'front' ? 1 : -1), z]
  const part = `${side}-caliper` as const
  return [
    { text: 'Piston', side: 'left', part, at: (pad) => at(0, 0.004, s * (0.0095 + pad)) },
    { text: 'Caliper', side: 'left', part, at: () => at(0.017, -0.02, s * 0.0165) },
    { text: 'Old pad', side: 'right', part, at: (pad) => at(0.012, 0.014, -s * (0.0049 + pad)) },
    { text: 'Tyre lever', side: 'right', part, at: () => at(0.026, 0, 0) },
  ]
}
/** The pads lie across the floor the same way as they sit in the bike. */
const comparing = (side: Side): Label[] => {
  const part = `${side}-pads` as const, right = NEW_PADS[side] > 0
  return [
    { text: 'Old', side: right ? 'left' : 'right', part, at: () => [0, 0, 0.0057] },
    { text: 'New', side: right ? 'right' : 'left', part, at: () => [NEW_PADS[side], 0, 0.0057] },
  ]
}

export const LABELS: Record<LabelSet, Label[]> = {
  'push-front': pushing('front', 1), 'push-rear': pushing('rear', -1),
  'compare-front': comparing('front'), 'compare-rear': comparing('rear'),
  'headset-top': [
    cutAt('headset', 'Top cap', 'left', 0.012, 0.1965, -1), cutAt('headset', 'Plug', 'left', 0.008, 0.162, -1), cutAt('headset', 'Frame', 'left', 0.024, 0.13, -1),
    cutAt('headset', 'Stem', 'right', 0.0175, 0.178, 1), cutAt('headset', 'Balls', 'right', 0.0203, 0.1445, 1), cutAt('headset', 'Fork tube', 'right', 0.0128, 0.128, 1),
  ],
  'headset-bottom': [
    cutAt('headset', 'Frame', 'left', 0.024, 0.02, -1), cutAt('headset', 'Fork', 'left', 0.021, -0.011, -1),
    cutAt('headset', 'Fork tube', 'right', 0.0128, 0.022, 1), cutAt('headset', 'Balls', 'right', 0.0203, 0.0045, 1),
  ],
  'headset-both': [
    cutAt('headset', 'Top bearing', 'left', 0.0203, 0.1445, -1), cutAt('headset', 'Bottom bearing', 'left', 0.0203, 0.0045, -1),
    cutAt('headset', 'Stem', 'right', 0.0175, 0.178, 1), cutAt('headset', 'Frame', 'right', 0.024, 0.09, 1), cutAt('headset', 'Fork', 'right', 0.021, -0.011, 1),
  ],
  'bracket-both': [
    cutAt('bracket', 'Bearing', 'left', 0.0168, -0.0443, -1), cutAt('bracket', 'Frame', 'left', 0.0233, -0.02, 1),
    cutAt('bracket', 'Bearing ', 'right', 0.0168, 0.0443, -1), { text: 'Crank axle', side: 'right', part: 'frame', at: () => [BB[0] - 0.012, BB[1], 0.057] },
  ],
  'bracket-close': [
    cutAt('bracket', 'Frame', 'left', 0.0233, 0.034, -1), { text: 'Axle', side: 'left', part: 'frame', at: () => [BB[0] - 0.012, BB[1], 0.032] },
    cutAt('bracket', 'Cup', 'right', 0.023, 0.0445, -1), cutAt('bracket', 'Balls', 'right', 0.0168, 0.0443, -1), cutAt('bracket', 'Seal', 'right', 0.0185, 0.0481, 1),
  ],
  'hub-both': [
    cutAt('hub', 'Hub shell', 'left', 0.0145, -0.02, -1), cutAt('hub', 'Wheel bearing', 'left', 0.0137, -0.0345, 1), { text: 'Axle', side: 'left', part: 'frame', at: () => [REAR_AXLE[0] - 0.0075, REAR_AXLE[1], -0.072] },
    cutAt('hub', 'Gears', 'right', 0.05, cogZ(9), -1), cutAt('hub', 'Drum', 'right', 0.0165, 0.04, 1), cutAt('hub', 'Drum bearing', 'right', 0.0129, 0.0535, 1),
  ],
  'hub-catches': [
    { text: 'Catch', side: 'left', part: 'frame', at: catchAt }, { text: 'Drum', side: 'left', part: 'frame', at: () => [REAR_AXLE[0] - 0.0068, REAR_AXLE[1] - 0.0081, 0.0155] },
    { text: 'Wheel’s teeth', side: 'right', part: 'frame', at: () => [REAR_AXLE[0] + 0.0172, REAR_AXLE[1] + 0.01, 0.0165] }, { text: 'Axle', side: 'right', part: 'frame', at: () => [REAR_AXLE[0] + 0.003, REAR_AXLE[1] - 0.002, 0.0195] },
  ],
  pads: [
    { text: 'Hose', side: 'left', part: 'front-caliper', at: () => [-0.003, 0.034, -0.012] },
    { text: 'Fluid', side: 'left', part: 'front-caliper', at: () => [-0.007, 0.002, -0.0188] },
    { text: 'Piston', side: 'left', part: 'front-caliper', at: (pad) => [-0.008, -0.004, -0.0095 - pad] },
    { text: 'Disc', side: 'right', part: 'front-rotor', at: () => [-0.03, 0.073, 0] },
    { text: 'Brake pad', side: 'right', part: 'front-pads', at: (pad) => [-0.011, 0.004, 0.0028 + pad] },
    { text: 'Caliper', side: 'right', part: 'front-caliper', at: () => [-0.006, -0.02, 0.016] },
  ],
  lever: [],
  all: [
    { text: 'Lever', side: 'left', part: 'left-lever', at: () => [0.072, -0.05, 0] },
    { text: 'Disc', side: 'left', part: 'front-rotor', at: () => [0.05, 0.05, 0] },
    { text: 'Hose', side: 'right', part: 'front-caliper', at: () => [-0.0535, 0.194, -0.016] },
    { text: 'Caliper', side: 'right', part: 'front-caliper', at: () => [-0.01, 0.01, -0.02] },
  ],
}

/** Filled in by the overlay: one entry per label, in the order above. */
export const elements = new Map<string, { name: HTMLElement | null; line: SVGLineElement | null; dot: SVGCircleElement | null }>()

/** Height of a name plus the space below it, and what the title and buttons cover. */
const ROW = 32, TOP = 66, BOTTOM = 64, EDGE = 10

export function placeLabels(look: LabelSet | null, pad: number, open: number, rig: Rig, toScreen: (p: THREE.Vector3) => { x: number; y: number }, width: number, height: number) {
  if (!look) return
  for (const side of ['left', 'right'] as const) {
    const rows = LABELS[look].filter((l) => l.side === side).map((l) => {
      const { pos, quat } = rig.shown.get(l.part)!
      // Parts that spin keep their label still.
      const turn = l.part === 'front-rotor' ? new THREE.Quaternion() : quat
      const p = toScreen(new THREE.Vector3(...l.at(pad, open)).applyQuaternion(turn).add(pos))
      return { l, p, y: p.y - 13 }
    }).sort((a, b) => a.y - b.y)
    // Keep names level with what they point at, without touching one another.
    rows.forEach((r, i) => { r.y = Math.max(r.y, i ? rows[i - 1].y + ROW : TOP) })
    for (let i = rows.length - 1; i >= 0; i--) rows[i].y = Math.min(rows[i].y, i === rows.length - 1 ? height - BOTTOM - 26 : rows[i + 1].y - ROW)
    for (const { l, p, y } of rows) {
      const e = elements.get(`${look} ${l.text}`)
      if (!e?.name || !e.line || !e.dot) continue
      const w = e.name.offsetWidth
      const x = side === 'left' ? EDGE : width - EDGE - w
      e.name.style.transform = `translate(${x}px, ${y}px)`
      const set = (o: SVGElement, a: Record<string, number>) => { for (const [k, v] of Object.entries(a)) o.setAttribute(k, v.toFixed(1)) }
      set(e.line, { x1: side === 'left' ? x + w : x, y1: y + 13, x2: p.x, y2: p.y })
      set(e.dot, { cx: p.x, cy: p.y })
    }
  }
}
