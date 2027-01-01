import { PARTS, PART_IDS, type PartId } from './parts'

export type Fitted = ReadonlySet<PartId>

/** Parts that must come off before `id` can. */
export function removeBlockers(id: PartId, on: Fitted): PartId[] {
  return PART_IDS.filter(
    (other) => on.has(other) && (PARTS[id].takeOffFirst.includes(other) || PARTS[other].putOnFirst.includes(id)),
  )
}

/** What stops a loose part being fitted. */
export function fitBlockers(id: PartId, on: Fitted): { takeOff: PartId[]; putOn: PartId[] } {
  return {
    takeOff: PARTS[id].takeOffFirst.filter((p) => on.has(p)),
    putOn: PARTS[id].putOnFirst.filter((p) => !on.has(p)),
  }
}

const list = (ids: PartId[]) => {
  const names = ids.map((id) => `the ${PARTS[id].name.toLowerCase()}`)
  const last = names.pop()
  return names.length ? `${names.join(', ')} and ${last}` : last
}

/** Why a part can't move right now, or null if it can. */
export function whyBlocked(id: PartId, on: Fitted): { text: string; blockers: PartId[] } | null {
  if (PARTS[id].travelsWith === null) return { text: 'The frame stays on the stand.', blockers: [] }
  if (on.has(id)) {
    const blockers = removeBlockers(id, on)
    return blockers.length ? { text: `Take ${list(blockers)} off first.`, blockers } : null
  }
  const { takeOff, putOn } = fitBlockers(id, on)
  if (takeOff.length) return { text: `Take ${list(takeOff)} off first.`, blockers: takeOff }
  if (putOn.length) return { text: `Put ${list(putOn)} back first.`, blockers: putOn }
  return null
}

/** Parts in an order they can be removed in. Throws on a circular dependency. */
export function stripOrder(): PartId[] {
  const on = new Set<PartId>(PART_IDS)
  const order: PartId[] = []
  for (;;) {
    const next = PART_IDS.find((id) => on.has(id) && whyBlocked(id, on) === null)
    if (!next) break
    on.delete(next)
    order.push(next)
  }
  if (on.size > 1) throw new Error(`Circular dependency between: ${[...on].join(', ')}`)
  return order
}

/**
 * Which part a drag should move. Pulling on a tyre, disc or cassette while the
 * wheel is on the bike means pulling on the wheel.
 */
export function dragTarget(id: PartId, on: Fitted): PartId {
  const parent = PARTS[id].travelsWith
  return on.has(id) && parent && on.has(parent) && PARTS[id].takeOffFirst.includes(parent)
    ? dragTarget(parent, on)
    : id
}
