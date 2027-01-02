import { beforeEach, describe, expect, it } from 'vitest'
import { FULL, PRESSES, bubbling, isWinding, jobFor, newJob, onSpot, readJob, stage, wind, type Chain, type JobKind, type Pads, type Puncture, type Side } from './job'
import { PART_IDS, type PartId } from './parts'
import { whyBlocked } from './rules'
import { format, parse } from './save'
import { useBike } from './store'

const s = () => useBike.getState()
const now = () => stage(s().job!, s().fitted)
/** Do whatever the job asks for next. */
function follow() {
  const at = now()
  if (at.kind === 'move') {
    expect(whyBlocked(at.part, s().fitted)).toBeNull()
    s().setFitted(at.part, at.on)
  } else if (at.kind === 'find') s().repair({ found: true })
  else if (at.kind === 'thorn') s().repair({ thornOut: true })
  else if (at.kind === 'fix') s().repair({ fixed: 'patch' })
  else if (at.kind === 'pump') s().repair({ bar: (s().job as Puncture).bar + 1 })
  else if (at.kind === 'push') s().repair({ pushed: (s().job as Pads).pushed + 1 })
  else if (at.kind === 'compare') s().repair({ chosen: 'resin' })
  else if (at.kind === 'squeeze') s().repair({ firm: (s().job as Pads).firm + 1 })
  else if (at.kind === 'measure') s().repair({ checked: true })
  else if (at.kind === 'healthy') s().repair({ begun: true })
  else if (at.kind === 'lube') s().repair({ oil: 'dry' })
  else if (isWinding(at.kind)) s().repair(wind(s().job as Chain, at.kind, 1 / PRESSES))
  return at
}

const ORDER: Record<JobKind, string[]> = {
  puncture: ['1 -axle', '2 -wheel', '3 -tyre', '4 -tube', '5 find', '6 thorn', '7 fix', '8 +tube', '9 +tyre', '10 pump', '11 +wheel', '12 +axle'],
  pads: ['1 -axle', '2 -wheel', '3 push', '4 -pads', '5 compare', '6 +pads', '7 +wheel', '8 +axle', '9 squeeze'],
  chain: ['1 measure', '1 healthy', '2 scrub', '3 wipe', '4 lube', '5 oil', '6 buff'],
}

describe('repairs', () => {
  beforeEach(() => useBike.setState({ ...useBike.getInitialState(), fitted: new Set(PART_IDS), guide: null, mode: 'workshop' }))

  for (const kind of ['puncture', 'pads', 'chain'] as JobKind[]) for (const side of (kind === 'chain' ? ['rear'] : ['front', 'rear']) as Side[]) {
    it(`goes through every step in order, ${kind}, ${side}`, () => {
      s().startJob(kind, side)
      const seen: string[] = []
      for (let i = 0; now().kind !== 'done'; i++) {
        const at = follow()
        const text = at.kind === 'move' ? `${at.n} ${at.on ? '+' : '-'}${at.part.split('-')[1]}` : `${at.n} ${at.kind}`
        if (seen.at(-1) !== text) seen.push(text)
        expect(i).toBeLessThan(30)
      }
      expect(seen).toEqual(ORDER[kind])
      expect(s().fitted.size).toBe(PART_IDS.length)
    })
  }

  it('still finishes when people undo and wander off', () => {
    for (let run = 0; run < 40; run++) {
      useBike.setState({ fitted: new Set(PART_IDS), history: [] })
      s().startJob((['pads', 'puncture', 'chain'] as const)[run % 3], run % 2 ? 'front' : 'rear')
      for (let i = 0; i < 40; i++) {
        const dice = Math.random()
        if (dice < 0.25) s().undo()
        else if (dice < 0.6) {
          const id = PART_IDS[1 + Math.floor(Math.random() * 38)] as PartId
          if (whyBlocked(id, s().fitted) === null) s().setFitted(id, !s().fitted.has(id))
        } else if (now().kind !== 'done') follow()
      }
      for (let i = 0; now().kind !== 'done'; i++) { follow(); expect(i).toBeLessThan(80) }
    }
  })

  it('lets the air out when the tyre comes off again', () => {
    s().startJob('puncture', 'front')
    while (now().kind !== 'done') follow()
    expect((s().job as Puncture).bar).toBe(FULL)
    for (const id of ['front-axle', 'front-wheel', 'front-tyre'] as const) s().setFitted(id, false)
    expect((s().job as Puncture).bar).toBe(0)
  })

  it('bubbles more the closer you look', () => {
    for (const random of [0, 0.5, 0.999]) {
      const job = newJob('puncture', 'front', () => random) as Puncture
      expect(bubbling(job)).toBe(0)
      expect(bubbling({ ...job, search: job.hole - 15 })).toBeLessThan(bubbling({ ...job, search: job.hole + 5 }))
      expect(onSpot({ ...job, search: job.hole })).toBe(true)
      expect(onSpot({ ...job, search: job.hole + 10 })).toBe(false)
      // The valve is at 90 degrees.
      expect(Math.abs(job.hole - 90)).toBeGreaterThan(30)
    }
  })

  it('is offered on the right cards', () => {
    expect(jobFor('rear-tube')).toEqual({ kind: 'puncture', side: 'rear' })
    expect(jobFor('front-pads')).toEqual({ kind: 'pads', side: 'front' })
    expect(jobFor('chain')).toEqual({ kind: 'chain', side: 'rear' })
    for (const id of ['front-wheel', 'cassette', 'saddle', 'front-caliper'] as const) expect(jobFor(id)).toBeNull()
  })

  it('is saved, and a damaged one is dropped', () => {
    const job = { ...newJob('puncture', 'rear'), found: true }
    const base = { fitted: new Set(PART_IDS), mode: 'workshop' as const, guided: true, sound: false }
    expect(parse(format({ ...base, job }))!.job).toEqual(job)
    const pads = { ...newJob('pads', 'front'), pushed: 2 }
    expect(parse(format({ ...base, job: pads }))!.job).toEqual(pads)
    const chain = { ...newJob('chain', 'rear'), checked: true, begun: true, scrubbed: 0.5 }
    expect(parse(format({ ...base, job: chain }))!.job).toEqual(chain)
    expect(readJob({ ...chain, scrubbed: 9, oil: 'chip' })).toEqual({ ...chain, scrubbed: 1, oil: null })
    // Saved before there was more than one repair.
    const { kind: _, ...old } = job
    expect(readJob(old)).toEqual(job)
    for (const bad of [{ kind: 'pads', side: 'front' }, { kind: 'chain', side: 'rear', scrubbed: 1 }, { ...job, kind: 'wheel' }, null, 1, {}, { side: 'middle' }, { side: 'front', hole: 'x' }]) expect(readJob(bad)).toBeNull()
  })
})
