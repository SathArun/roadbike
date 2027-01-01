/** Picture settings, best first. `shadow` is the size of the shadow map, 0 for none. */
export interface Level { dpr: number; shadow: number }

/** The steps that make a difference on a screen with this many pixels per point. */
export function levelsFor(screen: number): Level[] {
  const all = [[2, 2048], [1.5, 2048], [1.25, 1024], [1, 0]].map(([cap, shadow]) => ({ dpr: Math.min(screen, cap), shadow }))
  return all.filter((l, i) => i === 0 || l.dpr !== all[i - 1].dpr || l.shadow !== all[i - 1].shadow)
}

/** Slower than about 42 pictures a second is worth doing something about. */
const SLOW = 24
const SAMPLES = 30
/** Pictures to ignore after a change, while the graphics chip gets ready. */
const SETTLE = 8

/**
 * Lowers the picture quality a step at a time while it runs slowly. If a step doesn't
 * help, something else is setting the pace, such as a phone's battery saver, so it goes
 * back a step and leaves things alone.
 */
export class Quality {
  level = 0
  private times: number[] = []
  private skip = SETTLE
  private before: number | null = null
  private done = false

  constructor(private count: number) {}

  /** Time since the last picture, while something is moving. True if the level changed. */
  sample(ms: number): boolean {
    if (this.done || this.skip-- > 0) return false
    this.times.push(ms)
    if (this.times.length < SAMPLES) return false
    const typical = this.times.sort((a, b) => a - b)[SAMPLES / 2]
    this.times = []
    if (this.before !== null && typical > this.before * 0.87) {
      this.level--
      this.done = true
      return true
    }
    this.before = null
    if (typical <= SLOW || this.level === this.count - 1) return false
    this.before = typical
    this.level++
    this.skip = SETTLE
    return true
  }
}
