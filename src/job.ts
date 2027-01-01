import { stepTowards } from './hints'
import type { PartId } from './parts'
import type { Fitted } from './rules'

/** Guided repairs. Each one runs from a fault to a bike that is ready to ride. */
export type Side = 'front' | 'rear'
/** `side` is null while that is being chosen. */
export interface Puncture {
  kind: 'puncture'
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
export interface Pads {
  kind: 'pads'
  side: Side | null
  /** How many pushes the pistons have had, out of PUSHES. */
  pushed: number
  /** The new pads, once picked. */
  chosen: 'resin' | 'metal' | null
  /** Squeezes of the lever, out of SQUEEZES. */
  firm: number
}
export interface Chain {
  kind: 'chain'
  /** The chain is at the back, so there is nothing to choose. */
  side: 'rear'
  /** Measured for wear, and then started on. */
  checked: boolean
  begun: boolean
  /** How much of the chain has been through each of these, 0 to 1. */
  scrubbed: number
  wiped: number
  oiled: number
  buffed: number
  oil: 'wet' | 'dry' | null
}
export type Job = Puncture | Pads | Chain
export type JobKind = Job['kind']

export const FULL = 5
export const PUSHES = 3
export const SQUEEZES = 4
export const STEPS: Record<JobKind, number> = { puncture: 12, pads: 9, chain: 6 }
/** Presses of the button that take the whole chain round once. */
export const PRESSES = 3
/** Bubbles show from this far away, in degrees, and mark the spot this close. */
const SHOWS = 24, SPOT = 7

export type Stage =
  | { kind: 'choose' | 'find' | 'thorn' | 'fix' | 'pump' | 'push' | 'compare' | 'squeeze' | 'measure' | 'healthy' | 'scrub' | 'wipe' | 'lube' | 'oil' | 'buff' | 'done'; n: number }
  | { kind: 'move'; n: number; part: PartId; on: boolean }

export function newJob(kind: JobKind, side: Side | null, random = Math.random): Job {
  if (kind === 'pads') return { kind, side, pushed: 0, chosen: null, firm: 0 }
  if (kind === 'chain') return { kind, side: 'rear', checked: false, begun: false, scrubbed: 0, wiped: 0, oiled: 0, buffed: 0, oil: null }
  // Well away from the valve, which is at the top, and from where the search starts.
  const hole = Math.round(130 + random() * 190)
  return { kind, side, hole, search: 0, found: false, thornOut: false, fixed: null, bar: 0 }
}

/**
 * What to do next. Worked out from the bike as it is now, so it stays right if someone
 * undoes a step or takes other parts off along the way.
 */
export function stage(job: Job, fitted: Fitted): Stage {
  if (!job.side) return { kind: 'choose', n: 0 }
  if (job.kind === 'chain') return chainStage(job, fitted)
  return job.kind === 'pads' ? padsStage(job, job.side, fitted) : punctureStage(job, job.side, fitted)
}

/** The next move towards a part being on or off. `off` and `on` give the step number of each part. */
function mover(fitted: Fitted, off: Partial<Record<PartId, number>>, on: Partial<Record<PartId, number>>) {
  return (part: PartId, want: boolean, n = 1): Stage => {
    const step = stepTowards({ id: part, on: want }, fitted)
    // Anything else was taken off along the way, so it counts as part of this step.
    return { kind: 'move', part: step.id, on: step.on, n: (step.on ? on : off)[step.id] ?? (want ? on : off)[part] ?? n }
  }
}

function punctureStage(job: Puncture, side: Side, fitted: Fitted): Stage {
  const [axle, wheel, tyre, tube] = [`${side}-axle`, `${side}-wheel`, `${side}-tyre`, `${side}-tube`] as const
  const move = mover(fitted, { [axle]: 1, [wheel]: 2, [tyre]: 3, [tube]: 4 }, { [tube]: 8, [tyre]: 9, [wheel]: 11, [axle]: 12 })
  if (!job.fixed) {
    if (fitted.has(tube)) return move(tube, false)
    return !job.found ? { kind: 'find', n: 5 } : !job.thornOut ? { kind: 'thorn', n: 6 } : { kind: 'fix', n: 7 }
  }
  if (!fitted.has(tube)) return move(tube, true)
  if (!fitted.has(tyre)) return move(tyre, true)
  if (job.bar < FULL) return { kind: 'pump', n: 10 }
  if (!fitted.has(wheel)) return move(wheel, true)
  if (!fitted.has(axle)) return move(axle, true)
  return { kind: 'done', n: STEPS.puncture }
}

function padsStage(job: Pads, side: Side, fitted: Fitted): Stage {
  const [axle, wheel, pads, caliper] = [`${side}-axle`, `${side}-wheel`, `${side}-pads`, `${side}-caliper`] as const
  const lever = leverFor(side)
  const move = mover(fitted, { [axle]: 1, [wheel]: 2, [pads]: 4 }, { [pads]: 6, [wheel]: 7, [axle]: 8 })
  if (!job.chosen) {
    if (fitted.has(wheel)) return move(wheel, false)
    // The old pads stay in for this, to protect the pistons.
    if (job.pushed < PUSHES) return { kind: 'push', n: 3 }
    return fitted.has(pads) ? move(pads, false) : { kind: 'compare', n: 5 }
  }
  if (!fitted.has(pads)) return move(pads, true)
  if (!fitted.has(caliper)) return move(caliper, true, 7)
  if (!fitted.has(wheel)) return move(wheel, true)
  if (!fitted.has(axle)) return move(axle, true)
  if (!fitted.has(lever)) return move(lever, true, 9)
  return job.firm < SQUEEZES ? { kind: 'squeeze', n: 9 } : { kind: 'done', n: STEPS.pads }
}

/** What has to be on the bike for the pedals to pull the chain round. */
export const DRIVE: PartId[] = [
  'freehub', 'cassette', 'lockring', 'rear-wheel', 'rear-axle', 'right-crank', 'chainrings', 'left-crank',
  'right-pedal', 'left-pedal', 'front-derailleur', 'rear-derailleur', 'chain',
]
function chainStage(job: Chain, fitted: Fitted): Stage {
  const at: Stage = !job.checked ? { kind: 'measure', n: 1 } : !job.begun ? { kind: 'healthy', n: 1 }
    : job.scrubbed < 1 ? { kind: 'scrub', n: 2 } : job.wiped < 1 ? { kind: 'wipe', n: 3 }
    : !job.oil ? { kind: 'lube', n: 4 } : job.oiled < 1 ? { kind: 'oil', n: 5 }
    : job.buffed < 1 ? { kind: 'buff', n: 6 } : { kind: 'done', n: STEPS.chain }
  const missing = at.kind !== 'done' && DRIVE.find((id) => !fitted.has(id))
  return missing ? mover(fitted, {}, {})(missing, true, at.n) : at
}

/** The steps done by pedalling backwards, and what each one adds to. */
const WINDS = { scrub: 'scrubbed', wipe: 'wiped', oil: 'oiled', buff: 'buffed' } as const
export type Winding = keyof typeof WINDS
export const isWinding = (kind: string | undefined): kind is Winding => kind !== undefined && kind in WINDS
/** Pull this much more of the chain through, as a share of its length. */
export function wind(job: Chain, kind: Winding, more: number): Partial<Chain> {
  const now = job[WINDS[kind]] + more
  return { [WINDS[kind]]: now > 0.995 ? 1 : Math.round(now * 1e4) / 1e4 }
}
export const wound = (job: Chain, kind: Winding) => job[WINDS[kind]]
/** How many times round the chain has been in all. */
export const laps = (job: Chain) => job.scrubbed + job.wiped + job.oiled + job.buffed

/** The lever that works a brake on this bike. */
export const leverFor = (side: Side): PartId => (side === 'front' ? 'left-lever' : 'right-lever')

const apart = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180)
/** How strongly it bubbles where someone is looking, 0 to 1. */
export const bubbling = (job: Puncture) => Math.max(0, 1 - apart(job.search, job.hole) / SHOWS)
export const onSpot = (job: Puncture) => apart(job.search, job.hole) <= SPOT

/** Checks a job from a save. Early saves only had punctures, and didn't say so. */
export function readJob(data: unknown): Job | null {
  const j = data as Record<string, unknown> | null
  if (!j || (j.side !== 'front' && j.side !== 'rear')) return null
  const { side } = j
  const count = (v: unknown, most: number) => Math.min(most, Math.max(0, Math.round(v as number)))
  if (j.kind === 'pads') {
    if (![j.pushed, j.firm].every(Number.isFinite)) return null
    const chosen = j.chosen === 'resin' || j.chosen === 'metal' ? j.chosen : null
    return { kind: 'pads', side, pushed: count(j.pushed, PUSHES), chosen, firm: count(j.firm, SQUEEZES) }
  }
  if (j.kind === 'chain') {
    const parts = [j.scrubbed, j.wiped, j.oiled, j.buffed]
    if (!parts.every(Number.isFinite)) return null
    const [scrubbed, wiped, oiled, buffed] = parts.map((v) => Math.min(1, Math.max(0, v as number)))
    return {
      kind: 'chain', side: 'rear', checked: j.checked === true, begun: j.begun === true,
      scrubbed, wiped, oiled, buffed, oil: j.oil === 'wet' || j.oil === 'dry' ? j.oil : null,
    }
  }
  if ((j.kind ?? 'puncture') !== 'puncture' || ![j.hole, j.search, j.bar].every(Number.isFinite)) return null
  return {
    kind: 'puncture', side, hole: j.hole as number, search: j.search as number, found: j.found === true, thornOut: j.thornOut === true,
    fixed: j.fixed === 'patch' || j.fixed === 'new' ? j.fixed : null, bar: count(j.bar, FULL),
  }
}

/** The repair that suits a part, for its card. */
export function jobFor(id: PartId): { kind: JobKind; side: Side } | null {
  if (id === 'chain') return { kind: 'chain', side: 'rear' }
  const [side, what] = id.split('-') as [Side, string]
  if (what === 'tyre' || what === 'tube') return { kind: 'puncture', side }
  return what === 'pads' ? { kind: 'pads', side } : null
}
