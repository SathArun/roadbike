/**
 * Bike dimensions in metres. Origin on the ground below the bottom bracket,
 * +X to the front wheel, +Y up, +Z to the drive side (the rider's right).
 */
export type V3 = [number, number, number]

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]

const rad = (deg: number) => (deg * Math.PI) / 180

export const WHEEL_R = 0.336
export const BB: V3 = [0, 0.266, 0]
export const REAR_AXLE: V3 = [-0.404, WHEEL_R, 0]
export const FRONT_AXLE: V3 = [0.585, WHEEL_R, 0]

/** Unit vector up the steering axis (73 degree head angle). */
export const STEER_UP: V3 = [-Math.cos(rad(73)), Math.sin(rad(73)), 0]
const FORK_OFFSET = 0.045
/** Bottom of the head tube, where the fork meets the frame. */
export const CROWN: V3 = add(
  add(FRONT_AXLE, mul([STEER_UP[1], -STEER_UP[0], 0], -FORK_OFFSET)),
  mul(STEER_UP, 0.378),
)
export const HEAD_TOP: V3 = add(CROWN, mul(STEER_UP, 0.14))

/** Unit vector up the seat tube (73.5 degrees). */
export const SEAT_UP: V3 = [-Math.cos(rad(73.5)), Math.sin(rad(73.5)), 0]
export const SEAT_TOP: V3 = add(BB, mul(SEAT_UP, 0.5))

/** The bike is held this far off the floor so that wheels can drop out. */
export const LIFT = 0.28

/** Unit vector along the stem, which rises 11 degrees. */
export const STEM_DIR: V3 = [Math.cos(rad(11)), Math.sin(rad(11)), 0]
/** Unit vector along the right crank. The left one points the other way. */
export const PEDAL_DIR: V3 = [Math.cos(rad(-25)), Math.sin(rad(-25)), 0]

/** Radius at which a chain sits on a gear with this many teeth. */
export const gearRadius = (teeth: number) => 0.0127 / (2 * Math.sin(Math.PI / teeth))
export const COGS = [11, 12, 13, 14, 15, 17, 19, 21, 24, 27, 30, 34]
/** Sideways position of a cog, smallest first, relative to the wheel centre. */
export const cogZ = (i: number) => 0.0598 - i * 0.0036
export const RINGS = { big: { teeth: 52, z: 0.0485 }, small: { teeth: 36, z: 0.041 } }
/** The rear derailleur's two small wheels, relative to the rear axle. */
export const JOCKEY = { r: 0.021, guide: [0.012, -0.095] as const, tension: [0.045, -0.163] as const }
