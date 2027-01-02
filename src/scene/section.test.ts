import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { PART_IDS } from '../parts'
import { LABELS } from './labels'
import { Motion, VIEWS, cutOf, firstView, insideOf, isCut, type Controls, type Cut, type CutView } from './motion'
import { Rig } from './rig'
import { Sections, TEETH } from './section'

const CUTS = Object.keys(VIEWS) as Cut[]
const at = (show: Cut, c: Partial<Controls> = {}): Controls => ({ show, pedalling: true, ring: 1, cog: 5, squeeze: 0, spins: 0, open: 1, ...c })
const run = (m: Motion, secs: number, calm = false, each = () => {}) => { for (let i = 0; i < secs * 60; i++) { m.tick(1 / 60, calm); each() } }
const meshes = (o: THREE.Object3D) => { const all: THREE.Mesh[] = []; o.traverseVisible((m) => { if (m instanceof THREE.Mesh) all.push(m) }); return all }

describe('looking inside', () => {
  it('opens a cut and closes it again, leaving everything in place', () => {
    for (const cut of CUTS) {
      const m = new Motion()
      m.set(at(cut))
      run(m, 0.3)
      expect(m.open).toBeGreaterThan(0)
      expect(m.open).toBeLessThan(1)
      run(m, 3)
      expect(m.open).toBe(1)
      m.set({ ...at(cut), show: null, pedalling: false })
      run(m, 2)
      expect(!m.active && m.open === 0 && m.steer === 0, cut).toBe(true)
    }
  })

  it('turns only what turns with the bar', () => {
    const rig = new Rig()
    rig.motion.set(at('headset'))
    run(rig.motion, 1)
    expect(Math.abs(rig.motion.steer)).toBeGreaterThan(0.2)
    const moved = PART_IDS.filter((id) => {
      const pos = new THREE.Vector3(), quat = new THREE.Quaternion()
      rig.motion.turn(id, pos, quat, 0)
      return quat.angleTo(new THREE.Quaternion()) > 0.1
    })
    for (const id of ['fork', 'stem', 'handlebar', 'front-wheel', 'left-lever'] as const) expect(moved).toContain(id)
    for (const id of ['frame', 'saddle', 'rear-wheel', 'chainrings'] as const) expect(moved).not.toContain(id)
  })

  it('cuts solid shapes half away', () => {
    for (const cut of CUTS) {
      const s = new Sections(), m = new Motion()
      m.set(at(cut))
      s.update(cut, firstView(cut), m, 0, true)
      const whole = meshes(s.group).map((o) => o.geometry.drawRange.count).filter(Number.isFinite)
      run(m, 1, true)
      s.update(cut, firstView(cut), m, 0, true)
      const half = meshes(s.group).map((o) => o.geometry.drawRange.count).filter(Number.isFinite)
      expect(whole.length).toBeGreaterThan(2)
      expect(half).toEqual(whole.map((n) => n / 2))
      // A surface that is closed and faces outwards has a positive volume.
      for (const { geometry: { attributes: { position: p }, drawRange } } of meshes(s.group).filter((o) => Number.isFinite(o.geometry.drawRange.count))) {
        expect(drawRange.start + drawRange.count).toBeLessThan(p.count)
        let volume = 0
        const [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3())
        for (let i = 0; i < p.count; i += 3) volume += a.fromBufferAttribute(p, i).dot(b.fromBufferAttribute(p, i + 1).cross(c.fromBufferAttribute(p, i + 2)))
        expect(volume).toBeGreaterThan(0)
      }
    }
  })

  it('springs the catches out to drive, and in once for every tooth when coasting', () => {
    const s = new Sections(), m = new Motion()
    m.set(at('hub'))
    const fold = () => {
      s.update('hub', 'hub-catches', m, 1 / 60, false)
      // The pivot of a catch is the only group of the drum's own groups with something to turn.
      return Math.max(...s.group.children[0].children[1].children.filter((o) => o instanceof THREE.Group).map((o) => Math.abs(o.children[0].rotation.z)))
    }
    fold()
    run(m, 3, false, fold)
    expect(fold()).toBeLessThan(0.001)
    m.set(at('hub', { pedalling: false }))
    m.pace = 0.1
    while (m.speed.cassette > 0) { m.tick(1 / 60, false); fold() }
    const from = m.angle.wheel
    let clicks = 0, was = fold()
    while (m.angle.wheel - from < Math.PI) { m.tick(1 / 60, false); const now = fold(); if (now < was) clicks++; was = now }
    expect(Math.abs(clicks - TEETH / 2)).toBeLessThanOrEqual(1)
  })

  it('has a way in from the right parts, and names in every view', () => {
    for (const id of PART_IDS) {
      const view = insideOf(id)
      if (view) expect(view in VIEWS[cutOf(view)], id).toBe(true)
    }
    for (const cut of CUTS) for (const view of Object.keys(VIEWS[cut]) as CutView[]) {
      const labels = LABELS[view]
      expect(new Set(labels.map((l) => l.text)).size, view).toBe(labels.length)
    }
    expect(isCut('brake')).toBe(false)
  })
})
