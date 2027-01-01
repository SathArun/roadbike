import type { CardId } from './cards'
import {
  BB, CROWN, FRONT_AXLE, HEAD_TOP, PEDAL_DIR, REAR_AXLE, SEAT_TOP, SEAT_UP, STEER_UP, STEM_DIR,
  add, mul, sub, type V3,
} from './geometry'

/**
 * The only source of truth for how the bike fits together. The rules and the 3D
 * scene both read from here. Parts are listed after whatever they travel with.
 */
export const PART_IDS = [
  'frame',
  'lower-bearing', 'upper-bearing', 'fork', 'stem', 'top-cap',
  'handlebar', 'left-lever', 'right-lever', 'bar-tape',
  'front-axle', 'front-wheel', 'front-tube', 'front-tyre', 'front-rotor',
  'rear-axle', 'rear-wheel', 'rear-tube', 'rear-tyre', 'rear-rotor', 'freehub', 'cassette', 'lockring',
  'front-caliper', 'front-pads', 'rear-caliper', 'rear-pads',
  'bottom-bracket', 'right-crank', 'chainrings', 'left-crank', 'left-pedal', 'right-pedal',
  'front-derailleur', 'rear-derailleur', 'chain',
  'seatpost', 'seat-clamp', 'saddle',
] as const
export type PartId = (typeof PART_IDS)[number]

export const GROUPS = {
  frame: 'Frame', steering: 'Steering', cockpit: 'Handlebar', front: 'Front wheel', rear: 'Rear wheel',
  brakes: 'Brakes', drive: 'Pedals and gears', seat: 'Seat',
} as const
export type GroupId = keyof typeof GROUPS

export interface Part {
  name: string
  group: GroupId
  card: CardId
  /** What the part is attached to and moves with. null = never removed. */
  travelsWith: PartId | null
  /** Must be off before this can come off or go on. */
  takeOffFirst: PartId[]
  /** Must be on before this can be fitted. */
  putOnFirst: PartId[]
  /** Pivot position, relative to the pivot of what it travels with. */
  mount: V3
  /** The straight path it takes on its way off. Unit vector and metres. */
  slide: { dir: V3; length: number }
  /** Where its middle rests once off ([x, z]), and how it lies (XYZ Euler). */
  floor: { at: [number, number]; rot: V3 }
  /** How far it moves when the bike is spread apart, relative to what it travels with. */
  spread: V3
}

const Q = Math.PI / 2
/** Undoes the lean of the steering and seat tube, so rings lie flat. */
const LEAN = -0.29
const UP: V3 = [0, 1, 0]
const DOWN: V3 = [0, -1, 0]
const BACK: V3 = [-1, 0, 0]
const AHEAD: V3 = [1, 0, 0]
const RIGHT: V3 = [0, 0, 1]
const LEFT: V3 = [0, 0, -1]

const FLAT: V3 = [-Q, 0, 0]
const FRONT_HUB = sub(FRONT_AXLE, CROWN)

type Spec = Omit<Part, 'takeOffFirst' | 'putOnFirst' | 'slide'> & {
  off?: PartId[]; on?: PartId[]; slide: [V3, number]
}
const part = ({ off = [], on = [], slide: [dir, length], ...rest }: Spec): Part => ({
  ...rest, takeOffFirst: off, putOnFirst: on, slide: { dir, length },
})

export const PARTS: Record<PartId, Part> = {
  frame: part({
    name: 'Frame', group: 'frame', card: 'frame', travelsWith: null,
    mount: [0, 0, 0], slide: [UP, 0], floor: { at: [0, 0], rot: [0, 0, 0] }, spread: [0, 0, 0],
  }),

  // --- steering ---
  'lower-bearing': part({
    name: 'Lower headset bearing', group: 'steering', card: 'bearing', travelsWith: 'frame', off: ['fork'],
    mount: CROWN, slide: [mul(STEER_UP, -1), 0.05], floor: { at: [0.19, 0.4], rot: [0, 0, LEAN] }, spread: mul(STEER_UP, -0.07),
  }),
  'upper-bearing': part({
    name: 'Upper headset bearing', group: 'steering', card: 'bearing', travelsWith: 'frame', off: ['fork'],
    mount: HEAD_TOP, slide: [STEER_UP, 0.05], floor: { at: [0.11, 0.4], rot: [0, 0, LEAN] }, spread: mul(STEER_UP, 0.05),
  }),
  fork: part({
    name: 'Fork', group: 'steering', card: 'fork', travelsWith: 'frame', off: ['front-wheel'], on: ['upper-bearing', 'lower-bearing'],
    mount: CROWN, slide: [mul(STEER_UP, -1), 0.22], floor: { at: [-0.42, 1.27], rot: [0, 0, Q + LEAN] }, spread: mul(STEER_UP, -0.17),
  }),
  stem: part({
    name: 'Stem', group: 'steering', card: 'stem', travelsWith: 'fork', on: ['fork'],
    mount: mul(STEER_UP, 0.175), slide: [STEER_UP, 0.07], floor: { at: [0.34, 1.6], rot: [0, 0, 0] }, spread: mul(STEER_UP, 0.3),
  }),
  'top-cap': part({
    name: 'Top cap', group: 'steering', card: 'top-cap', travelsWith: 'fork', on: ['stem'],
    mount: mul(STEER_UP, 0.196), slide: [STEER_UP, 0.06], floor: { at: [0.02, 0.4], rot: [0, 0, Q + LEAN] }, spread: mul(STEER_UP, 0.42),
  }),

  // --- handlebar ---
  handlebar: part({
    name: 'Handlebar', group: 'cockpit', card: 'handlebar', travelsWith: 'stem',
    mount: mul(STEM_DIR, 0.1), slide: [AHEAD, 0.09], floor: { at: [0.53, 1.35], rot: [0, Q, 0] }, spread: [0.1, 0.02, 0],
  }),
  'left-lever': part({
    name: 'Left brake lever', group: 'cockpit', card: 'lever', travelsWith: 'handlebar', off: ['bar-tape'],
    mount: [0.078, 0, -0.211], slide: [AHEAD, 0.08], floor: { at: [0.53, 1.62], rot: [0, 0, 0] }, spread: [0.11, 0, -0.04],
  }),
  'right-lever': part({
    name: 'Right brake lever', group: 'cockpit', card: 'lever', travelsWith: 'handlebar', off: ['bar-tape'],
    mount: [0.078, 0, 0.211], slide: [AHEAD, 0.08], floor: { at: [0.69, 1.62], rot: [0, 0, 0] }, spread: [0.11, 0, 0.04],
  }),
  'bar-tape': part({
    name: 'Bar tape', group: 'cockpit', card: 'tape', travelsWith: 'handlebar', on: ['left-lever', 'right-lever'],
    mount: [0, 0, 0], slide: [BACK, 0.07], floor: { at: [-0.5, 1.84], rot: [0, Q, 0] }, spread: [-0.13, 0.05, 0],
  }),

  // --- front wheel ---
  'front-axle': part({
    name: 'Front thru-axle', group: 'front', card: 'axle', travelsWith: 'fork',
    mount: FRONT_HUB, slide: [LEFT, 0.14], floor: { at: [0.7, 0.29], rot: [0, 0.4, 0] }, spread: [0.14, -0.04, -0.32],
  }),
  'front-wheel': part({
    name: 'Front wheel', group: 'front', card: 'front-wheel', travelsWith: 'fork', off: ['front-axle'], on: ['fork'],
    mount: FRONT_HUB, slide: [DOWN, 0.15], floor: { at: [0.52, 0.8], rot: FLAT }, spread: [0.14, -0.04, 0],
  }),
  'front-tube': part({
    name: 'Front inner tube', group: 'front', card: 'tube', travelsWith: 'front-wheel', off: ['front-wheel'],
    mount: [0, 0, 0], slide: [RIGHT, 0.06], floor: { at: [0.52, -1.2], rot: FLAT }, spread: [0, 0, 0.14],
  }),
  'front-tyre': part({
    name: 'Front tyre', group: 'front', card: 'tyre', travelsWith: 'front-wheel', off: ['front-wheel'], on: ['front-tube'],
    mount: [0, 0, 0], slide: [RIGHT, 0.06], floor: { at: [0.52, -0.5], rot: FLAT }, spread: [0, 0, 0.27],
  }),
  'front-rotor': part({
    name: 'Front brake disc', group: 'front', card: 'rotor', travelsWith: 'front-wheel', off: ['front-wheel'],
    mount: [0, 0, -0.041], slide: [LEFT, 0.05], floor: { at: [0.33, 0.28], rot: FLAT }, spread: [0, 0, -0.1],
  }),

  // --- rear wheel ---
  'rear-axle': part({
    name: 'Rear thru-axle', group: 'rear', card: 'axle', travelsWith: 'frame',
    mount: REAR_AXLE, slide: [LEFT, 0.17], floor: { at: [-0.72, 0.13], rot: [0, -0.4, 0] }, spread: [-0.2, 0, -0.46],
  }),
  'rear-wheel': part({
    name: 'Rear wheel', group: 'rear', card: 'rear-wheel', travelsWith: 'frame', off: ['rear-axle'],
    mount: REAR_AXLE, slide: [DOWN, 0.15], floor: { at: [-0.52, 0.8], rot: FLAT }, spread: [-0.2, 0, 0],
  }),
  'rear-tube': part({
    name: 'Rear inner tube', group: 'rear', card: 'tube', travelsWith: 'rear-wheel', off: ['rear-wheel'],
    mount: [0, 0, 0], slide: [RIGHT, 0.06], floor: { at: [-0.52, -1.2], rot: FLAT }, spread: [0, 0, -0.2],
  }),
  'rear-tyre': part({
    name: 'Rear tyre', group: 'rear', card: 'tyre', travelsWith: 'rear-wheel', off: ['rear-wheel'], on: ['rear-tube'],
    mount: [0, 0, 0], slide: [RIGHT, 0.06], floor: { at: [-0.52, -0.5], rot: FLAT }, spread: [0, 0, -0.33],
  }),
  'rear-rotor': part({
    name: 'Rear brake disc', group: 'rear', card: 'rotor', travelsWith: 'rear-wheel', off: ['rear-wheel'],
    mount: [0, 0, -0.054], slide: [LEFT, 0.05], floor: { at: [-0.48, 0.28], rot: FLAT }, spread: [0, 0, -0.09],
  }),
  freehub: part({
    name: 'Freehub', group: 'rear', card: 'freehub', travelsWith: 'rear-wheel', off: ['rear-wheel'],
    mount: [0, 0, 0.04], slide: [RIGHT, 0.06], floor: { at: [-0.18, 0.4], rot: FLAT }, spread: [0, 0, 0.09],
  }),
  cassette: part({
    name: 'Cassette', group: 'rear', card: 'cassette', travelsWith: 'rear-wheel', off: ['rear-wheel'], on: ['freehub'],
    mount: [0, 0, 0.04], slide: [RIGHT, 0.06], floor: { at: [-0.3, 0.27], rot: FLAT }, spread: [0, 0, 0.17],
  }),
  lockring: part({
    name: 'Cassette lockring', group: 'rear', card: 'lockring', travelsWith: 'rear-wheel', off: ['rear-wheel'], on: ['cassette'],
    mount: [0, 0, 0.0635], slide: [RIGHT, 0.05], floor: { at: [-0.1, 0.4], rot: FLAT }, spread: [0, 0, 0.23],
  }),

  // --- brakes ---
  'front-caliper': part({
    name: 'Front brake caliper', group: 'brakes', card: 'caliper', travelsWith: 'fork', off: ['front-wheel'],
    mount: add(FRONT_HUB, [-0.056, 0.05, -0.043]), slide: [BACK, 0.07], floor: { at: [0.48, 0.27], rot: [0, 0, 0] }, spread: [-0.12, 0.02, -0.1],
  }),
  'front-pads': part({
    name: 'Front brake pads', group: 'brakes', card: 'pads', travelsWith: 'front-caliper', off: ['front-wheel'],
    mount: [0, 0, 0], slide: [[-0.8, 0.6, 0], 0.05], floor: { at: [0.58, 0.27], rot: [Q, 0, 0] }, spread: [-0.08, 0.06, 0],
  }),
  'rear-caliper': part({
    name: 'Rear brake caliper', group: 'brakes', card: 'caliper', travelsWith: 'frame', off: ['rear-wheel'],
    mount: add(REAR_AXLE, [0.073, 0.018, -0.056]), slide: [UP, 0.07], floor: { at: [-0.63, 0.27], rot: [0, 0, 0] }, spread: [0.02, 0.1, -0.16],
  }),
  'rear-pads': part({
    name: 'Rear brake pads', group: 'brakes', card: 'pads', travelsWith: 'rear-caliper', off: ['rear-wheel'],
    mount: [0, 0, 0], slide: [UP, 0.05], floor: { at: [-0.72, 0.27], rot: [Q, 0, 0] }, spread: [0, 0.09, 0],
  }),

  // --- pedals and gears ---
  'bottom-bracket': part({
    name: 'Bottom bracket', group: 'drive', card: 'bottom-bracket', travelsWith: 'frame', off: ['right-crank'],
    mount: BB, slide: [RIGHT, 0.11], floor: { at: [0.53, 1.8], rot: [0, 0.5, 0] }, spread: [0, 0, 0.13],
  }),
  'right-crank': part({
    name: 'Right crank', group: 'drive', card: 'right-crank', travelsWith: 'frame', off: ['left-crank'], on: ['bottom-bracket'],
    mount: BB, slide: [RIGHT, 0.14], floor: { at: [0.13, 1.83], rot: [Q, 0, 0] }, spread: [0, 0, 0.3],
  }),
  chainrings: part({
    name: 'Chainrings', group: 'drive', card: 'chainrings', travelsWith: 'right-crank', off: ['right-crank'],
    mount: [0, 0, 0], slide: [LEFT, 0.06], floor: { at: [-0.14, 1.84], rot: FLAT }, spread: [0, 0, -0.06],
  }),
  'left-crank': part({
    name: 'Left crank', group: 'drive', card: 'left-crank', travelsWith: 'right-crank', on: ['right-crank'],
    mount: [0, 0, -0.066], slide: [LEFT, 0.06], floor: { at: [0.36, 1.83], rot: [Q, 0, 0] }, spread: [0, 0, -0.44],
  }),
  'left-pedal': part({
    name: 'Left pedal', group: 'drive', card: 'pedal', travelsWith: 'left-crank',
    mount: add(mul(PEDAL_DIR, -0.172), [0, 0, -0.008]), slide: [LEFT, 0.06], floor: { at: [-0.08, 1.03], rot: [0, 0, 0] }, spread: [0, 0, -0.09],
  }),
  'right-pedal': part({
    name: 'Right pedal', group: 'drive', card: 'pedal', travelsWith: 'right-crank',
    mount: add(mul(PEDAL_DIR, 0.172), [0, 0, 0.076]), slide: [RIGHT, 0.06], floor: { at: [0.08, 1.03], rot: [0, 0, 0] }, spread: [0, 0, 0.09],
  }),
  'front-derailleur': part({
    name: 'Front derailleur', group: 'drive', card: 'front-derailleur', travelsWith: 'frame',
    mount: add(BB, [-0.02, 0.122, 0.046]), slide: [RIGHT, 0.07], floor: { at: [0.2, 1.58], rot: [0, 0, 0] }, spread: [-0.03, 0.12, 0.16],
  }),
  'rear-derailleur': part({
    name: 'Rear derailleur', group: 'drive', card: 'rear-derailleur', travelsWith: 'frame',
    mount: REAR_AXLE, slide: [BACK, 0.1], floor: { at: [0.06, 1.56], rot: FLAT }, spread: [-0.1, -0.06, 0.32],
  }),
  chain: part({
    name: 'Chain', group: 'drive', card: 'chain', travelsWith: 'frame',
    on: ['right-crank', 'chainrings', 'front-derailleur', 'rear-derailleur'],
    mount: BB, slide: [RIGHT, 0.09], floor: { at: [-0.4, 1.54], rot: FLAT }, spread: [0, 0, 0.44],
  }),

  // --- seat ---
  seatpost: part({
    name: 'Seatpost', group: 'seat', card: 'seatpost', travelsWith: 'frame', on: ['seat-clamp'],
    // Lies on its side, so an attached saddle rests on the floor too.
    mount: SEAT_TOP, slide: [SEAT_UP, 0.15], floor: { at: [0.13, 1.26], rot: [Q, 0, Q] }, spread: mul(SEAT_UP, 0.19),
  }),
  'seat-clamp': part({
    name: 'Seat clamp', group: 'seat', card: 'seat-clamp', travelsWith: 'frame', off: ['seatpost'],
    mount: SEAT_TOP, slide: [SEAT_UP, 0.05], floor: { at: [0.02, 0.5], rot: [0, 0, LEAN] }, spread: mul(SEAT_UP, 0.04),
  }),
  saddle: part({
    name: 'Saddle', group: 'seat', card: 'saddle', travelsWith: 'seatpost',
    mount: mul(SEAT_UP, 0.205), slide: [UP, 0.07], floor: { at: [0, 0.78], rot: [0, -Q, 0] }, spread: [0, 0.08, 0],
  }),
}

export const REMOVABLE = PART_IDS.filter((id) => PARTS[id].travelsWith !== null)
