// Turns as the fights need them, as quaternions [x, y, z, w]. A character looks along its own -z.

import { degreesOf, multiplyTurns, turnFromDegrees } from '../matrix.mjs';

const RADIAN = Math.PI / 180;

/** The angle about y, in radians. 0 looks along -z of the world. */
export const yawOf = ([x, y, z, w]) => Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y));

export const turnOfYaw = (yaw) => [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];

/** Turns +z onto `way` (0x27fb80). So one who faces a point is turned by `turnAlong(own place - point)`. */
export function turnAlong([x, y, z]) {
  return turnFromDegrees([0, 0, 0, 1], -Math.atan2(y, Math.hypot(x, z)) / RADIAN, Math.atan2(x, z) / RADIAN, 0);
}

/** The same turn, but standing straight up. */
export const upright = (turn) => turnFromDegrees([0, 0, 0, 1], 0, degreesOf(turn).y, 0);

/** First `b`, then `a`. */
export const joined = (a, b) => multiplyTurns([0, 0, 0, 1], a, b);

/** `v` turned. */
export function turned([x, y, z, w], [vx, vy, vz]) {
  const [tx, ty, tz] = [2 * (y * vz - z * vy), 2 * (z * vx - x * vz), 2 * (x * vy - y * vx)];
  return [vx + w * tx + y * tz - z * ty, vy + w * ty + z * tx - x * tz, vz + w * tz + x * ty - y * tx];
}

/** How far apart two turns are, 0 to pi. */
export function angleBetween(a, b) {
  const w = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]);
  return 2 * Math.acos(Math.min(w, 1));
}

/** The way of a blow of so many N s, from the turn of who strikes and the blow's own angles, both in radians (0x2f5870). */
export function blowAlong(turn, { force, dirX, dirY }) {
  const aim = turnFromDegrees([0, 0, 0, 1], dirX / RADIAN, dirY / RADIAN, 0);
  return turned(joined(turn, aim), [0, 0, -force]);
}

/** An angle between two others, back in the range from -pi to pi. */
export function wrap(angle) {
  if (angle > Math.PI) return angle - 2 * Math.PI;
  return angle < -Math.PI ? angle + 2 * Math.PI : angle;
}
