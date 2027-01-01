import { describe, expect, it } from 'vitest'
import { PARTS, PART_IDS, REMOVABLE, type PartId } from './parts'
import { dragTarget, stripOrder, whyBlocked } from './rules'

const all = () => new Set<PartId>(PART_IDS)

describe('rules', () => {
  it('has no circular dependency', () => {
    expect(stripOrder()).toHaveLength(REMOVABLE.length)
  })

  it('explains what is in the way', () => {
    expect(whyBlocked('front-wheel', all())).toEqual({
      text: 'Take the front thru-axle off first.', blockers: ['front-axle'],
    })
    expect(whyBlocked('fork', all())?.blockers).toEqual(['stem', 'front-wheel'])
    expect(whyBlocked('frame', all())).not.toBeNull()
  })

  it('lets the chain come off at any time, but not go on without its gears', () => {
    const on = all()
    expect(whyBlocked('chain', on)).toBeNull()
    for (const id of ['chain', 'rear-derailleur'] as const) on.delete(id)
    expect(whyBlocked('chain', on)?.text).toBe('Put the rear derailleur back first.')
  })

  it('pulls the wheel when you grab its tyre, disc or gears', () => {
    const on = all()
    expect(dragTarget('front-tyre', on)).toBe('front-wheel')
    expect(dragTarget('cassette', on)).toBe('rear-wheel')
    expect(dragTarget('chainrings', on)).toBe('right-crank')
    expect(dragTarget('chain', on)).toBe('chain')
    on.delete('front-wheel')
    expect(dragTarget('front-tyre', on)).toBe('front-tyre')
  })

  it('needs the fork back before the front wheel', () => {
    const on = all()
    for (const id of ['front-axle', 'front-wheel', 'fork'] as const) on.delete(id)
    expect(whyBlocked('front-wheel', on)?.text).toBe('Put the fork back first.')
  })

  it('can undo every move, and can always finish stripping', () => {
    for (let run = 0; run < 50; run++) {
      const on = all()
      for (let i = 0; i < 100; i++) {
        const movable = REMOVABLE.filter((id) => whyBlocked(id, on) === null)
        const id = movable[Math.floor(Math.random() * movable.length)]
        if (!on.delete(id)) on.add(id)
        expect(whyBlocked(id, on)).toBeNull()
      }
      for (let id; (id = REMOVABLE.find((p) => on.has(p) && whyBlocked(p, on) === null)); ) on.delete(id)
      expect([...on]).toEqual(['frame'])
    }
  })

  it('has unit slide directions and lists parents before children', () => {
    for (const id of PART_IDS) {
      const p = PARTS[id]
      expect(Math.hypot(...p.slide.dir)).toBeCloseTo(1)
      if (p.travelsWith) expect(PART_IDS.indexOf(p.travelsWith)).toBeLessThan(PART_IDS.indexOf(id))
    }
  })
})
