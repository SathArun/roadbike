import { PARTS, type PartId } from './parts'
import { stripOrder, whyBlocked, type Fitted } from './rules'

/** One thing to do: take a part off, or put it on. */
export interface Step { id: PartId; on: boolean }
/** Which way someone is working. */
export type Aim = 'apart' | 'together'

const ORDER = stripOrder()

/** The first move that can be made now on the way to a goal. */
export function stepTowards(goal: Step, fitted: Fitted): Step {
  let step = goal
  // Each turn follows one blocker, so this can never need more turns than parts.
  for (let i = 0; i <= ORDER.length; i++) {
    const blocked = whyBlocked(step.id, fitted)
    if (!blocked?.blockers.length) return step
    // In assembly order, or hints could go round in circles: chainrings go on before
    // the crank, even though the chain needs both.
    const order = blocked.blockers.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))
    const id = fitted.has(order[0]) ? order[0] : order.at(-1)!
    step = { id, on: !fitted.has(id) }
  }
  throw new Error(`No way to reach ${goal.id}`)
}

/** The next sensible move, or null if there is nothing left to do. */
export function nextStep(aim: Aim, fitted: Fitted): Step | null {
  const on = aim === 'together'
  const id = (on ? [...ORDER].reverse() : ORDER).find((p) => fitted.has(p) !== on)
  return id ? stepTowards({ id, on }, fitted) : null
}

const the = (id: PartId) => `the ${PARTS[id].name.toLowerCase()}`
const phrase = ({ id, on }: Step) => (on ? `put ${the(id)} back` : `take ${the(id)} off`)

export function hintText(step: Step, goal: Step | null): string {
  return goal && goal.id !== step.id ? `To ${phrase(goal)}, first ${phrase(step)}.` : `Next, ${phrase(step)}.`
}
