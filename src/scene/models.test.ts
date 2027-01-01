import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { PARTS, PART_IDS, REMOVABLE } from '../parts'
import { model, turnedBox } from './models'
import { Rig } from './rig'

describe('rig', () => {
  it('rests every loose part on the floor, and returns each one exactly', () => {
    const rig = new Rig()
    rig.explore = rig.exploreGoal = 0
    const home = new Map(REMOVABLE.map((id) => [id, rig.mountPose(id).pos]))
    const run = () => { for (let i = 0; i < 400 && (i < 2 || rig.busy); i++) rig.tick(1 / 20) }
    REMOVABLE.forEach((id, i) => rig.toFloor(id, i * 0.05))
    run()
    for (const id of REMOVABLE) expect(rig.body(id).pos.y + turnedBox(id, id).min.y, id).toBeCloseTo(0.002, 5)
    REMOVABLE.forEach((id, i) => rig.toMount(id, undefined, i * 0.05))
    run()
    for (const id of REMOVABLE) expect(rig.body(id).pos.distanceTo(home.get(id)!), id).toBeLessThan(1e-9)
  })
})

describe('fastenings', () => {
  const tick = (rig: Rig, secs: number) => { for (let i = 0; i < secs * 60; i++) rig.tick(1 / 60) }
  it('come undone before the part moves, and are done up again', () => {
    for (const id of ['seatpost', 'chain'] as const) {
      const rig = new Rig()
      rig.explore = rig.exploreGoal = 0
      const heard: string[] = []
      rig.heard = (what) => heard.push(what)
      rig.toFloor(id, 0, true)
      tick(rig, 0.8)
      expect(rig.undone[id], id).toBeGreaterThan(0.3)
      expect(rig.body(id).slide).toBe(0)
      tick(rig, 3)
      expect(rig.busy).toBe(false)
      expect(rig.undone[id]).toBe(id === 'seatpost' ? 1 : 0)
      rig.toMount(id)
      tick(rig, 3)
      expect(rig.undone[id]).toBe(0)
      expect(rig.busy).toBe(false)
      expect(heard).toEqual(['off', 'floor', 'on'])
    }
  })
  it('make no sound when a saved bike is loaded', () => {
    const rig = new Rig()
    const heard: string[] = []
    rig.heard = (what) => heard.push(what)
    rig.restore(new Set(PART_IDS.filter((id) => id !== 'saddle')), false)
    tick(rig, 1)
    expect(heard).toEqual([])
  })
})

describe('models', () => {
  it('stay light enough for a phone', () => {
    let triangles = 0
    for (const id of PART_IDS) for (const { g } of model(id).solids) triangles += g.index!.count / 3
    console.log('triangles', triangles)
    expect(triangles).toBeLessThan(150_000)
  })

  it('have real shapes', () => {
    for (const id of PART_IDS) {
      for (const { g } of model(id).solids) expect(g.attributes.position.array.every(Number.isFinite), id).toBe(true)
      expect(model(id).box.isEmpty(), id).toBe(false)
    }
  })

  it('do not overlap on the workshop floor', () => {
    const spots = REMOVABLE.map((id) => {
      const { at } = PARTS[id].floor
      const size = turnedBox(id, id).getSize(new THREE.Vector3())
      const r = size.x > 0.6 && size.z > 0.6 ? size.x / 2 : 0
      return { id, at, w: size.x / 2, d: size.z / 2, r }
    })
    const clashes: string[] = []
    spots.forEach((a, i) => spots.slice(i + 1).forEach((b) => {
      const dx = Math.abs(a.at[0] - b.at[0]), dz = Math.abs(a.at[1] - b.at[1])
      const [round, other] = a.r ? [a, b] : [b, a]
      const hit = a.r && b.r ? Math.hypot(dx, dz) < a.r + b.r
        : round.r ? Math.hypot(Math.max(0, dx - other.w), Math.max(0, dz - other.d)) < round.r
        : dx < a.w + b.w && dz < a.d + b.d
      if (hit) clashes.push(`${a.id} / ${b.id} (${dx.toFixed(2)}, ${dz.toFixed(2)}; ${[a.w, a.d, b.w, b.d].map((n) => n.toFixed(2))})`)
    }))
    expect(clashes).toEqual([])
  })
})
