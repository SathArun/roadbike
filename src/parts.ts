import {
  CROWN, FRONT_AXLE, REAR_AXLE, SEAT_TOP, SEAT_UP, STEER_UP, mul, sub, type V3,
} from './geometry'

/**
 * The only source of truth for how the bike fits together. The rules and the 3D
 * scene both read from here. This is the touch-prototype subset of the spec.
 */
export interface Part {
  name: string
  blurb: string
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
  /** Where it rests once off. Rotation is XYZ Euler, in radians. */
  floor: { pos: V3; rot: V3 }
  /** Point to aim at for thin parts, relative to the pivot. Easier to grab. */
  grip?: V3
}

export const PART_IDS = [
  'frame', 'fork', 'front-axle', 'front-wheel', 'rear-axle', 'rear-wheel', 'seatpost', 'saddle',
] as const
export type PartId = (typeof PART_IDS)[number]

const Q = Math.PI / 2

export const PARTS: Record<PartId, Part> = {
  frame: {
    name: 'Frame',
    blurb: 'The backbone. Every other part bolts to it, so it stays on the stand.',
    travelsWith: null, takeOffFirst: [], putOnFirst: [],
    mount: [0, 0, 0], slide: { dir: [0, 1, 0], length: 0 }, floor: { pos: [0, 0, 0], rot: [0, 0, 0] },
  },
  fork: {
    name: 'Fork',
    blurb: 'Holds the front wheel and turns it when you steer. Its long tube runs up through the frame.',
    travelsWith: 'frame', takeOffFirst: ['front-wheel'], putOnFirst: [],
    mount: CROWN, slide: { dir: mul(STEER_UP, -1), length: 0.22 },
    floor: { pos: [-0.3, 0.07, 1.25], rot: [0, 0, Q] },
  },
  'front-axle': {
    name: 'Front thru-axle',
    blurb: 'A rod that passes through the fork and wheel and screws in, holding them together.',
    travelsWith: 'fork', takeOffFirst: [], putOnFirst: [],
    mount: sub(FRONT_AXLE, CROWN), slide: { dir: [0, 0, -1], length: 0.14 },
    floor: { pos: [0.2, 0.02, 0.4], rot: [0, 0.5, 0] }, grip: [0, 0, 0],
  },
  'front-wheel': {
    name: 'Front wheel',
    blurb: 'Steers the bike. It also does most of the work when you brake hard.',
    travelsWith: 'fork', takeOffFirst: ['front-axle'], putOnFirst: ['fork'],
    mount: sub(FRONT_AXLE, CROWN), slide: { dir: [0, -1, 0], length: 0.15 },
    floor: { pos: [0.5, 0.06, 0.76], rot: [Q, 0, 0] },
  },
  'rear-axle': {
    name: 'Rear thru-axle',
    blurb: 'Holds the rear wheel in the frame, and keeps it lined up with the gears and brake.',
    travelsWith: 'frame', takeOffFirst: [], putOnFirst: [],
    mount: REAR_AXLE, slide: { dir: [0, 0, -1], length: 0.17 },
    floor: { pos: [-0.2, 0.02, 0.4], rot: [0, -0.5, 0] }, grip: [0, 0, 0],
  },
  'rear-wheel': {
    name: 'Rear wheel',
    blurb: 'Drives the bike forward. The chain turns it, and it carries most of your weight.',
    travelsWith: 'frame', takeOffFirst: ['rear-axle'], putOnFirst: [],
    mount: REAR_AXLE, slide: { dir: [0, -1, 0], length: 0.15 },
    floor: { pos: [-0.5, 0.075, 0.76], rot: [Q, 0, 0] },
  },
  seatpost: {
    name: 'Seatpost',
    blurb: 'Sets your saddle height. It slides inside the frame, and a clamp holds it in place.',
    travelsWith: 'frame', takeOffFirst: [], putOnFirst: [],
    mount: SEAT_TOP, slide: { dir: SEAT_UP, length: 0.15 },
    // Lying on its side, so an attached saddle rests on the floor too.
    floor: { pos: [0.44, 0.08, 1.25], rot: [Q, 0, Q] },
  },
  saddle: {
    name: 'Saddle',
    blurb: 'Carries your weight through your sit bones. Its rails let you adjust tilt and reach.',
    travelsWith: 'seatpost', takeOffFirst: [], putOnFirst: [],
    mount: mul(SEAT_UP, 0.205), slide: { dir: [0, 1, 0], length: 0.07 },
    floor: { pos: [0, 0.05, 0.78], rot: [0, -Q, 0] },
  },
}

export const REMOVABLE = PART_IDS.filter((id) => PARTS[id].travelsWith !== null)
