import { beforeEach, describe, expect, it } from 'vitest'
import { hintText, nextStep, stepTowards, type Aim } from './hints'
import { PART_IDS, REMOVABLE, type PartId } from './parts'
import { whyBlocked } from './rules'
import { format, isPossible, parse } from './save'
import { useBike } from './store'

const all = () => new Set<PartId>(PART_IDS)
/** A state reached by random moves. */
function muddle(moves = 400) {
  const on = all()
  for (let i = 0; i < moves; i++) {
    const id = REMOVABLE[Math.floor(Math.random() * REMOVABLE.length)]
    if (whyBlocked(id, on) === null && !on.delete(id)) on.add(id)
  }
  return on
}

describe('hints', () => {
  it('always lead to a finished job, from any state', () => {
    for (let run = 0; run < 60; run++) {
      for (const aim of ['apart', 'together'] as Aim[]) {
        const on = muddle()
        let moves = 0
        for (let step; (step = nextStep(aim, on)); moves++) {
          expect(whyBlocked(step.id, on)).toBeNull()
          if (step.on) on.add(step.id)
          else on.delete(step.id)
          expect(moves).toBeLessThan(90)
        }
        expect(on.size).toBe(aim === 'apart' ? 1 : PART_IDS.length)
      }
    }
  })

  it('lead to any blocked part, from any state', () => {
    for (let run = 0; run < 12; run++) {
      for (const id of REMOVABLE) {
        const on = muddle(200)
        const goal = { id, on: !on.has(id) }
        for (let i = 0; on.has(id) !== goal.on; i++) {
          const step = stepTowards(goal, on)
          expect(whyBlocked(step.id, on)).toBeNull()
          if (step.on) on.add(step.id)
          else on.delete(step.id)
          expect(i).toBeLessThan(40)
        }
      }
    }
  })

  it('say what to do', () => {
    const goal = { id: 'front-wheel', on: false } as const
    expect(hintText(stepTowards(goal, all()), goal)).toBe('To take the front wheel off, first take the front thru-axle off.')
    expect(hintText({ id: 'chain', on: true }, null)).toBe('Next, put the chain back.')
  })
})

describe('saving', () => {
  it('brings back any state exactly', () => {
    for (let i = 0; i < 100; i++) {
      const fitted = muddle()
      expect(isPossible(fitted)).toBe(true)
      expect(parse(format({ fitted, mode: 'workshop', guided: true, sound: true, job: null }))).toEqual({ fitted, mode: 'workshop', guided: true, sound: true, job: null })
    }
  })

  it('starts with a whole bike if the save is damaged, old or impossible', () => {
    for (const bad of [null, '', '{', 'null', '[]', '{"v":0,"off":[]}', '{"v":1}']) expect(parse(bad)).toBeNull()
    for (const off of [['nonsense'], ['frame'], ['fork'], [null], ['bottom-bracket']]) {
      expect(parse(JSON.stringify({ v: 1, off, mode: 'workshop', guided: true }))).toEqual({ fitted: all(), mode: 'workshop', guided: true, sound: false, job: null })
    }
  })
})

describe('store', () => {
  const s = () => useBike.getState()
  beforeEach(() => useBike.setState({ ...useBike.getInitialState(), guide: null, mode: 'workshop' }))

  it('undoes moves one at a time, and a bulk move in one go', () => {
    s().setFitted('chain', false)
    s().setFitted('saddle', false)
    s().setFitted('saddle', false) // no change, so nothing to undo
    s().commit(new Set<PartId>(['frame']))
    expect(s().undo()?.size).toBe(37)
    expect(s().undo()?.has('saddle')).toBe(true)
    expect(s().undo()?.size).toBe(39)
    expect(s().undo()).toBeNull()
  })

  it('keeps hinting towards the blocked part you chose', () => {
    s().select('fork')
    for (let i = 0; s().fitted.has('fork'); i++) {
      s().hint()
      const { id, on } = s().hinted!
      s().setFitted(id, on)
      expect(i).toBeLessThan(6)
    }
    expect(s().goal).toBeNull()
  })

  it('sticks to rebuilding when a hint has to take something off', () => {
    const on = all()
    for (const id of ['cassette', 'lockring', 'chain'] as const) on.delete(id)
    useBike.setState({ fitted: on, aim: 'together' })
    for (let i = 0; s().fitted.size < 39; i++) {
      s().hint()
      s().setFitted(s().hinted!.id, s().hinted!.on)
      expect(i).toBeLessThan(12)
    }
  })

  it('moves the guide on as each thing is done', () => {
    s().startGuide()
    s().turned()
    expect(s().guide?.step).toBe('tap')
    s().select('saddle')
    expect(s().guide?.step).toBe('tapped')
    s().guideNext()
    expect(s().guide).toEqual({ step: 'pull', target: 'right-pedal' })
    expect(s().mode).toBe('workshop')
    s().setFitted('right-pedal', false)
    expect(s().guide).toEqual({ step: 'refit', target: 'right-pedal' })
    s().setFitted('right-pedal', true)
    expect(s().guide?.step).toBe('end')
    s().guideNext()
    expect(s().guide).toBeNull()
    expect(s().guided).toBe(true)
  })

  it('can run the guide with everything already off', () => {
    useBike.setState({ fitted: new Set<PartId>(['frame']) })
    s().startGuide()
    s().setMode('workshop')
    expect(s().guide?.step).toBe('refit')
    expect(whyBlocked(s().guide!.target!, s().fitted)).toBeNull()
  })
})
