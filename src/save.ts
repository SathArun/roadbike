import { readJob, type Job } from './job'
import { PARTS, PART_IDS, type PartId } from './parts'
import type { Fitted } from './rules'

/** Progress kept in this browser. Raise VERSION only if old saves can't be read. */
const KEY = 'roadbike'
const VERSION = 1

export interface Saved {
  fitted: Fitted
  mode: 'explore' | 'workshop'
  /** The first-visit guide has been finished or skipped. */
  guided: boolean
  sound: boolean
  /** A repair that was under way. */
  job: Job | null
}

/** True if the rules could have led to this state. */
export function isPossible(fitted: Fitted): boolean {
  return fitted.has('frame') && [...fitted].every((id) => PARTS[id].putOnFirst.every((p) => fitted.has(p)))
}

/**
 * Reads a save, trusting nothing in it. Parts are stored as what is *off*, so a part
 * added to the app later simply starts out on the bike.
 */
export function parse(text: string | null): Saved | null {
  if (!text) return null
  try {
    const data = JSON.parse(text)
    if (data?.v !== VERSION || !Array.isArray(data.off)) return null
    const known = data.off.every((id: unknown) => (PART_IDS as readonly unknown[]).includes(id))
    const fitted = new Set<PartId>(PART_IDS.filter((id) => !data.off.includes(id)))
    return {
      fitted: known && isPossible(fitted) ? fitted : new Set(PART_IDS),
      mode: data.mode === 'workshop' ? 'workshop' : 'explore',
      guided: data.guided === true,
      sound: data.sound === true,
      job: readJob(data.job),
    }
  } catch {
    return null
  }
}

export const format = ({ fitted, mode, guided, sound, job }: Saved) =>
  JSON.stringify({ v: VERSION, off: PART_IDS.filter((id) => !fitted.has(id)), mode, guided, sound, job })

/** Storage can be missing, full or blocked. The app works without it. */
export function load(): Saved | null {
  try { return parse(localStorage.getItem(KEY)) } catch { return null }
}
export function save(state: Saved) {
  try { localStorage.setItem(KEY, format(state)) } catch { /* carry on without saving */ }
}
