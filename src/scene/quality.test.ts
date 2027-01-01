import { describe, expect, it } from 'vitest'
import { Quality, levelsFor } from './quality'

/** Draws 600 pictures on a pretend device that takes `ms(level)` for each. */
const on = (ms: (level: number) => number) => {
  const q = new Quality(4)
  let changes = 0
  for (let i = 0; i < 600; i++) if (q.sample(ms(q.level))) changes++
  return { level: q.level, changes }
}

describe('picture quality', () => {
  it('stays at its best when fast enough', () => expect(on(() => 16.7)).toEqual({ level: 0, changes: 0 }))
  it('drops only as far as it needs to', () => expect(on((l) => [40, 28, 17, 12][l])).toEqual({ level: 2, changes: 2 }))
  it('puts quality back when lowering it did not help', () => expect(on(() => 33.3)).toEqual({ level: 0, changes: 2 }))
  it('ignores the odd hiccup', () => {
    let i = 0
    expect(on(() => (i++ % 5 ? 16.7 : 120)).changes).toBe(0)
  })
  it('skips steps that change nothing on an ordinary screen', () => {
    expect(levelsFor(1)).toEqual([{ dpr: 1, shadow: 2048 }, { dpr: 1, shadow: 1024 }, { dpr: 1, shadow: 0 }])
    expect(levelsFor(3)).toHaveLength(4)
  })
})
