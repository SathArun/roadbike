import { stepTowards } from './hints'
import { PARTS, type PartId } from './parts'
import type { Fitted } from './rules'

/** Fixing a puncture, from a flat tyre to a bike that is ready to ride. */
export type Side = 'front' | 'rear'
export interface Job {
  /** Which tyre is flat. Null while that is being chosen. */
  side: Side | null
  /** Where the hole is, in degrees round the tube, and where someone is looking for it. */
  hole: number
  search: number
  found: boolean
  thornOut: boolean
  fixed: 'patch' | 'new' | null
  /** Pressure in the tyre, in bar. */
  bar: number
}

export const FULL = 5
/** Bubbles show from this far away, in degrees, and mark the spot this close. */
const SHOWS = 24, SPOT = 7

export type Stage =
  | { kind: 'choose' | 'find' | 'thorn' | 'fix' | 'pump' | 'done'; n: number }
  | { kind: 'move'; n: number; part: PartId; on: boolean }
export const STEPS = 12

export function newJob(side: Side | null, random = Math.random): Job {
  // Well away from the valve, which is at the top, and from where the search starts.
  const hole = Math.round(130 + random() * 190)
  return { side, hole, search: 0, found: false, thornOut: false, fixed: null, bar: 0 }
}

/**
 * What to do next. Worked out from the bike as it is now, so it stays right if someone
 * undoes a step or takes other parts off along the way.
 */
export function stage(job: Job, fitted: Fitted): Stage {
  if (!job.side) return { kind: 'choose', n: 0 }
  const id = (what: string) => `${job.side}-${what}` as PartId
  const order = ['axle', 'wheel', 'tyre', 'tube'].map(id)
  const move = (part: PartId, on: boolean): Stage => {
    const step = stepTowards({ id: part, on }, fitted)
    const at = order.indexOf(step.id)
    const n = at < 0 ? order.indexOf(part) : at
    // Putting back goes tube, tyre, pump, wheel, axle.
    return { kind: 'move', part: step.id, on: step.on, n: on ? [12, 11, 9, 8][n] : n + 1 }
  }
  const [axle, wheel, tyre, tube] = order
  if (!job.fixed) {
    if (fitted.has(tube)) return move(tube, false)
    return !job.found ? { kind: 'find', n: 5 } : !job.thornOut ? { kind: 'thorn', n: 6 } : { kind: 'fix', n: 7 }
  }
  if (!fitted.has(tube)) return move(tube, true)
  if (!fitted.has(tyre)) return move(tyre, true)
  if (job.bar < FULL) return { kind: 'pump', n: 10 }
  if (!fitted.has(wheel)) return move(wheel, true)
  if (!fitted.has(axle)) return move(axle, true)
  return { kind: 'done', n: STEPS }
}

const apart = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180)
/** How strongly it bubbles where someone is looking, 0 to 1. */
export const bubbling = (job: Job) => Math.max(0, 1 - apart(job.search, job.hole) / SHOWS)
export const onSpot = (job: Job) => apart(job.search, job.hole) <= SPOT

/** Checks a job from a save. */
export function readJob(data: unknown): Job | null {
  const j = data as Job | null
  if (!j || (j.side !== 'front' && j.side !== 'rear') || ![j.hole, j.search, j.bar].every(Number.isFinite)) return null
  const fixed = j.fixed === 'patch' || j.fixed === 'new' ? j.fixed : null
  return {
    side: j.side, hole: j.hole, search: j.search, found: j.found === true, thornOut: j.thornOut === true,
    fixed, bar: Math.min(FULL, Math.max(0, j.bar)),
  }
}

/** The job that suits a part, for its card. */
export const jobSide = (id: PartId): Side | null =>
  (/-(tyre|tube)$/.test(id) ? (PARTS[id].group as Side) : null)
