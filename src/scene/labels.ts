import * as THREE from 'three'
import type { PartId } from '../parts'
import type { Look } from '../store'
import type { Rig } from './rig'

/** Names pinned to things in the brake demo. */
interface Label {
  text: string
  /** Edge of the picture that the name sits against. */
  side: 'left' | 'right'
  part: PartId
  /** Point on the part, in its own space. `pad` is how far the pads have moved. */
  at: (pad: number) => [number, number, number]
}
export const LABELS: Record<Look, Label[]> = {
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

export function placeLabels(look: Look | null, rig: Rig, toScreen: (p: THREE.Vector3) => { x: number; y: number }, width: number, height: number) {
  if (!look) return
  for (const side of ['left', 'right'] as const) {
    const rows = LABELS[look].filter((l) => l.side === side).map((l) => {
      const { pos, quat } = rig.shown.get(l.part)!
      // Parts that spin keep their label still.
      const turn = l.part === 'front-rotor' ? new THREE.Quaternion() : quat
      const p = toScreen(new THREE.Vector3(...l.at(rig.motion.pad)).applyQuaternion(turn).add(pos))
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
