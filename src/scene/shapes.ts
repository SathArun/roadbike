import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { add, mul, sub, type V3 } from '../geometry'

/**
 * Small drawing kit. A model is a list of solids; each colour becomes one mesh.
 * `piece` names something that moves on its own inside a part, such as a brake pad.
 */
export interface Solid { g: THREE.BufferGeometry; c: Colour; piece?: string }
export const piece = (name: string, solids: Solid[]): Solid[] => solids.map((s) => ({ ...s, piece: name }))

export const COLOURS = {
  blue: { color: '#1f45c8', metalness: 0.1, roughness: 0.42 },
  black: { color: '#1b1c20', metalness: 0.1, roughness: 0.5 },
  rubber: { color: '#202125', metalness: 0, roughness: 0.9 },
  dark: { color: '#2f323a', metalness: 0.15, roughness: 0.4 },
  grey: { color: '#5b606c', metalness: 0.3, roughness: 0.4 },
  metal: { color: '#c9ced6', metalness: 0.5, roughness: 0.32 },
  red: { color: '#e3262e', metalness: 0.1, roughness: 0.4 },
  copper: { color: '#c56a2c', metalness: 0.3, roughness: 0.5 },
  pink: { color: '#ee8fa2', metalness: 0, roughness: 0.6 },
  white: { color: '#f4f4f2', metalness: 0, roughness: 0.6 },
} as const
export type Colour = keyof typeof COLOURS

const Y = new THREE.Vector3(0, 1, 0)
const vec = (v: V3) => new THREE.Vector3(...v)

/** Straight round tube between two points. */
export function rod(c: Colour, a: V3, b: V3, r: number, r2 = r, sides = 18): Solid {
  const d = vec(sub(b, a))
  const g = new THREE.CylinderGeometry(r2, r, d.length(), sides)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.clone().normalize()))
  return { c, g: g.translate(...mul(add(a, b), 0.5)) }
}

/** Ring with a square section, centred between two points on its axis. */
export function collar(c: Colour, a: V3, b: V3, inner: number, outer: number, sides = 40): Solid {
  const d = vec(sub(b, a))
  const h = d.length() / 2
  const g = new THREE.LatheGeometry(
    [[inner, -h], [outer, -h], [outer, h], [inner, h], [inner, -h]].map(([x, y]) => new THREE.Vector2(x, y)), sides,
  ).toNonIndexed()
  g.computeVertexNormals()
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.normalize()))
  return { c, g: g.translate(...mul(add(a, b), 0.5)) }
}

export function ball(c: Colour, at: V3, r: number): Solid {
  return { c, g: new THREE.SphereGeometry(r, 16, 12).translate(...at) }
}

/** Box, optionally turned about Z. */
export function box(c: Colour, at: V3, size: V3, turn = 0): Solid {
  return { c, g: new THREE.BoxGeometry(...size).rotateZ(turn).translate(...at) }
}

/** Round tube through a list of points. */
export function hose(c: Colour, points: V3[], r: number, segments = 40, sides = 10): Solid {
  return { c, g: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(vec)), segments, r, sides) }
}

/** Profile of [radius, z] points spun around the wheel axis. */
export function spin(c: Colour, profile: [number, number][], sides = 72): Solid {
  const g = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), sides)
  return { c, g: g.rotateX(Math.PI / 2) }
}

/** Flat outline pulled out along Z, centred on `z`. */
export function plate(c: Colour, outline: [number, number][], depth: number, z: number, hole?: number): Solid {
  const s = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)))
  if (hole) s.holes.push(new THREE.Path().absarc(0, 0, hole, 0, Math.PI * 2, true))
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 20 })
  return { c, g: g.translate(0, 0, z - depth / 2) }
}

export function gear(c: Colour, teeth: number, r: number, hole: number, depth: number, z: number): Solid {
  const outline: [number, number][] = []
  for (let i = 0; i < teeth; i++) {
    for (const [t, dr] of [[-0.32, -0.0028], [-0.1, 0.0034], [0.1, 0.0034], [0.32, -0.0028]]) {
      const a = ((i + t) / teeth) * Math.PI * 2
      outline.push([Math.cos(a) * (r + dr), Math.sin(a) * (r + dr)])
    }
  }
  return plate(c, outline, depth, z, hole)
}

/** One geometry per colour and moving piece, so a whole part costs only a few draw calls. */
export function weld(solids: Solid[]): Solid[] {
  const groups = new Map<string, { c: Colour; piece?: string; list: THREE.BufferGeometry[] }>()
  for (const { g, c, piece } of solids) {
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name)
    if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i))
    const key = `${c} ${piece ?? ''}`
    if (!groups.has(key)) groups.set(key, { c, piece, list: [] })
    groups.get(key)!.list.push(g)
  }
  return [...groups.values()].map(({ c, piece, list }) => ({ c, piece, g: mergeGeometries(list)! }))
}
