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
