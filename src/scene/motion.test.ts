import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { COGS, gearRadius } from '../geometry'
import { PART_IDS } from '../parts'
import { LINKS, chainPath } from './chain'
import { model } from './models'
import { Motion, metresPerTurn, type Controls } from './motion'
import { Rig } from './rig'

const at = (c: Partial<Controls>): Controls => ({ show: 'gears', pedalling: true, ring: 1, cog: 5, squeeze: 0, spins: 0, open: 0, ...c })
const run = (m: Motion, secs: number, calm = false) => { for (let i = 0; i < secs * 60; i++) m.tick(1 / 60, calm) }

describe('working parts', () => {
  it('keep the chain the same length in every gear', () => {
    const length = new Motion().path().total
    for (const ring of [0, 1] as const) {
      COGS.forEach((_, cog) => {
        const m = new Motion()
        m.set(at({ ring, cog }))
        run(m, 6)
        // The biggest pair of gears is the limit: it may pull a hair tighter.
        expect(Math.abs(m.path().total - length), `${ring} ${cog}`).toBeLessThan(0.0025)
        for (let i = 0; i < LINKS; i++) expect(m.path().at(i * 0.0127).toArray().every(Number.isFinite)).toBe(true)
      })
    }
  })

  it('turn the wheel by the ratio of the teeth', () => {
    const m = new Motion()
    m.set(at({}))
    run(m, 2)
    const { crank, wheel } = { ...m.angle }
    run(m, 4)
    expect((m.angle.wheel - wheel) / (m.angle.crank - crank)).toBeCloseTo(52 / 17, 1)
    expect(metresPerTurn(1, 5, 0.336)).toBeCloseTo(6.46, 1)
  })

  it('turn backwards to clean the chain, and leave the wheel still', () => {
    const m = new Motion()
    const length = m.path().total
    m.wind(length)
    run(m, 1)
    expect(m.busy).toBe(false)
    expect(m.travel).toBe(-length)
    // A little over two turns of the pedals for the whole chain.
    expect(m.angle.crank / (Math.PI * 2)).toBeCloseTo(-LINKS / 52, 1)
    expect(m.angle.wheel).toBe(0)
    m.wind(null)
    run(m, 1)
    expect(m.active).toBe(false)
    expect(m.angle.crank).toBeCloseTo(0)
    m.wind(length / 2)
    m.halt()
    run(m, 1 / 60)
    expect(m.active).toBe(false)
  })

  it('let the wheel roll on when pedalling stops', () => {
    const m = new Motion()
    m.set(at({}))
    run(m, 3)
    m.set(at({ pedalling: false }))
    run(m, 1)
    expect(m.speed.crank).toBe(0)
    expect(m.speed.cassette).toBe(0)
    expect(m.speed.wheel).toBeGreaterThan(2)
    run(m, 15)
    expect(m.speed.wheel).toBe(0)
    expect(m.busy).toBe(false)
  })

  it('brake only once the pads touch, and harder with more pull', () => {
    const after = (squeeze: number) => {
      const m = new Motion()
      m.set(at({ show: 'brake', pedalling: false, squeeze, spins: 1 }))
      run(m, 0.6)
      return m.speed.front
    }
    expect(after(0.45)).toBeCloseTo(after(0), 5)
    expect(after(0.7)).toBeLessThan(after(0.5))
    expect(after(1)).toBeLessThan(after(0.7))
  })

  it('leave every part exactly where it was', () => {
    for (const calm of [false, true]) {
      const rig = new Rig()
      const before = PART_IDS.map((id) => rig.shown.get(id)!.pos.clone())
      rig.calm = calm
      rig.motion.set(at({ ring: 0, cog: 9 }))
      for (let i = 0; i < 300; i++) rig.tick(1 / 60)
      expect(rig.shown.get('right-pedal')!.pos.distanceTo(before[PART_IDS.indexOf('right-pedal')])).toBeGreaterThan(0.01)
      rig.motion.set(at({ show: null, pedalling: false }))
      for (let i = 0; i < 300; i++) rig.tick(1 / 60)
      expect(rig.busy).toBe(false)
      expect(rig.motion.active).toBe(false)
      PART_IDS.forEach((id, i) => {
        expect(rig.shown.get(id)!.pos.distanceTo(before[i]), id).toBeLessThan(1e-9)
        expect(rig.shown.get(id)!.quat.angleTo(new THREE.Quaternion()), id).toBeLessThan(1e-6)
      })
      const still = new THREE.Matrix4()
      for (const [name, m] of Object.entries(rig.motion.pieces())) m.elements.forEach((e, i) => expect(e, name).toBeCloseTo(still.elements[i], 9))
    }
  })

  it('have a shape for every piece that moves', () => {
    const made = PART_IDS.flatMap((id) => model(id).solids.flatMap((s) => (s.piece ? `${id}:${s.piece}` : [])))
    for (const name of Object.keys(new Motion().pieces())) expect(made).toContain(name)
    expect(chainPath(gearRadius(52), 0, gearRadius(17), 5, 0).total / LINKS).toBeCloseTo(0.0127, 4)
  })
})
