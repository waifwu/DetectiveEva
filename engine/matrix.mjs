// Matrices, turns and the frames of a model.
//
// A matrix is 16 numbers in the order of `Matrix4.elements` in three.js: the axes
// right, up and at in 0-2, 4-6 and 8-10, the place in 12-14. A point is a column to the
// right of the matrix, so `multiply(out, a, b)` does b first, then a. The program keeps
// the same numbers in the same order, but calls them rows (0x135310).
//
// A turn is a quaternion x, y, z, w. All functions write to `out` and make no garbage.

import { notesOf } from '../formats/model.mjs';

const RADIAN = Math.PI / 180;

export const createMatrix = () => new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

export function multiply(out, a, b) {
  for (let column = 0; column < 16; column += 4) {
    const x = b[column];
    const y = b[column + 1];
    const z = b[column + 2];
    const w = b[column + 3];
    scratch[column] = a[0] * x + a[4] * y + a[8] * z + a[12] * w;
    scratch[column + 1] = a[1] * x + a[5] * y + a[9] * z + a[13] * w;
    scratch[column + 2] = a[2] * x + a[6] * y + a[10] * z + a[14] * w;
    scratch[column + 3] = a[3] * x + a[7] * y + a[11] * z + a[15] * w;
  }
  out.set(scratch);
  return out;
}
const scratch = createMatrix();

/** Scale, then turn, then move. The numbers start at `p`, `t` and `s` in their lists. */
export function compose(out, positions, turns, scales = null, p = 0, t = 0, s = 0) {
  const x = turns[t];
  const y = turns[t + 1];
  const z = turns[t + 2];
  const w = turns[t + 3];
  const sx = scales ? scales[s] : 1;
  const sy = scales ? scales[s + 1] : 1;
  const sz = scales ? scales[s + 2] : 1;
  out[0] = (1 - 2 * (y * y + z * z)) * sx;
  out[1] = 2 * (x * y + w * z) * sx;
  out[2] = 2 * (x * z - w * y) * sx;
  out[3] = 0;
  out[4] = 2 * (x * y - w * z) * sy;
  out[5] = (1 - 2 * (x * x + z * z)) * sy;
  out[6] = 2 * (y * z + w * x) * sy;
  out[7] = 0;
  out[8] = 2 * (x * z + w * y) * sz;
  out[9] = 2 * (y * z - w * x) * sz;
  out[10] = (1 - 2 * (x * x + y * y)) * sz;
  out[11] = 0;
  out[12] = positions[p];
  out[13] = positions[p + 1];
  out[14] = positions[p + 2];
  out[15] = 1;
  return out;
}

/** The 12 numbers of a frame in a model file: right, up, at, place. */
function fromFrame(out, frame) {
  for (let i = 0; i < 4; i += 1) {
    for (let k = 0; k < 3; k += 1) out[i * 4 + k] = frame[i * 3 + k];
    out[i * 4 + 3] = i === 3 ? 1 : 0;
  }
  return out;
}

/** The turn in a matrix without its scale. */
export function turnOf(out, matrix) {
  const sx = Math.hypot(matrix[0], matrix[1], matrix[2]) || 1;
  const sy = Math.hypot(matrix[4], matrix[5], matrix[6]) || 1;
  const sz = Math.hypot(matrix[8], matrix[9], matrix[10]) || 1;
  const [xx, yy, zz] = [matrix[0] / sx, matrix[5] / sy, matrix[10] / sz];
  // One of the four is always at least a half. The others follow from it.
  const parts = [1 + xx - yy - zz, 1 - xx + yy - zz, 1 - xx - yy + zz, 1 + xx + yy + zz];
  const big = parts.indexOf(Math.max(...parts));
  const r = Math.sqrt(parts[big]) / 2;
  const q = 1 / (4 * r);
  const [xy, xz, yz] = [
    [matrix[1] / sx, matrix[4] / sy], [matrix[2] / sx, matrix[8] / sz], [matrix[6] / sy, matrix[9] / sz],
  ];
  out[big] = r;
  if (big === 3) {
    out[0] = (yz[0] - yz[1]) * q;
    out[1] = (xz[1] - xz[0]) * q;
    out[2] = (xy[0] - xy[1]) * q;
  } else if (big === 0) {
    out[1] = (xy[0] + xy[1]) * q;
    out[2] = (xz[0] + xz[1]) * q;
    out[3] = (yz[0] - yz[1]) * q;
  } else if (big === 1) {
    out[0] = (xy[0] + xy[1]) * q;
    out[2] = (yz[0] + yz[1]) * q;
    out[3] = (xz[1] - xz[0]) * q;
  } else {
    out[0] = (xz[0] + xz[1]) * q;
    out[1] = (yz[0] + yz[1]) * q;
    out[3] = (xy[0] - xy[1]) * q;
  }
  return out;
}

/** b first, then a, as with matrices. `out` may be one of them. */
export function multiplyTurns(out, a, b) {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  out[0] = aw * bx + ax * bw + ay * bz - az * by;
  out[1] = aw * by - ax * bz + ay * bw + az * bx;
  out[2] = aw * bz + ax * by - ay * bx + az * bw;
  out[3] = aw * bw - ax * bx - ay * by - az * bz;
  return out;
}

/** Degrees around x, y and z. The turn is Ry * Rx * Rz, 'YXZ' in three.js (0x27e3f0 mode 3, 0x27e6e0). */
export function turnFromDegrees(out, x, y, z) {
  const [cx, cy, cz] = [x, y, z].map((angle) => Math.cos((angle * RADIAN) / 2));
  const [sx, sy, sz] = [x, y, z].map((angle) => Math.sin((angle * RADIAN) / 2));
  out[0] = sx * cy * cz + cx * sy * sz;
  out[1] = cx * sy * cz - sx * cy * sz;
  out[2] = cx * cy * sz - sx * sy * cz;
  out[3] = cx * cy * cz + sx * sy * sz;
  return out;
}

/** The way back: `{ x, y, z }` in degrees, with x between -90 and 90. */
export function degreesOf([x, y, z, w]) {
  const up = Math.max(-1, Math.min(1, 2 * (w * x - y * z)));
  const steep = Math.abs(up) > 0.9999999; // looking straight up or down: all of the turn counts as y
  return {
    x: Math.asin(up) / RADIAN,
    y: (steep ? Math.atan2(2 * (w * y - x * z), 1 - 2 * (y * y + z * z))
      : Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y))) / RADIAN,
    z: steep ? 0 : Math.atan2(2 * (x * y + w * z), 1 - 2 * (x * x + z * z)) / RADIAN,
  };
}

/** The short way round from a to b, 0 to 1 (0x27f240). */
export function mixTurns(out, a, b, amount) {
  let dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const sign = dot < 0 ? -1 : 1;
  dot *= sign;
  let from = 1 - amount;
  let to = amount;
  if (dot < 0.99) {
    const angle = Math.acos(dot);
    from = Math.sin(from * angle) / Math.sin(angle);
    to = Math.sin(to * angle) / Math.sin(angle);
  }
  for (let i = 0; i < 4; i += 1) out[i] = a[i] * from + b[i] * to * sign;
  const length = Math.hypot(out[0], out[1], out[2], out[3]);
  for (let i = 0; i < 4; i += 1) out[i] /= length;
  return out;
}

export function transform(out, matrix, x, y, z) {
  out[0] = matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12];
  out[1] = matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13];
  out[2] = matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14];
  return out;
}

const NAMED_ROOT = 900;

function readPart(clump, clumps) {
  const boneOf = clump.frames.map(({ bone }) => (bone === null ? -1 : clump.bones.findIndex(({ id }) => id === bone)));
  const notes = clump.frames.map(({ userData }) => notesOf(userData));
  const link = notes.find((one) => one.clumplink !== undefined)?.clumplink;
  const target = link === undefined ? -1 : clumps.findIndex(({ frames }) => frames.some(({ bone }) => bone === Number(link)));
  return {
    name: clump.name,
    bones: clump.bones.length,
    root: clump.bones.findIndex(({ id }) => id === NAMED_ROOT),
    parents: clump.frames.map(({ parent }) => parent),
    own: clump.frames.map(({ matrix }) => fromFrame(createMatrix(), matrix)),
    boneOf,
    notes,
    // The part's first frame hangs on a frame of another part for ever (0x2a5130).
    hangsOn: target < 0 ? null : { part: target, frame: clumps[target].frames.findIndex(({ bone }) => bone === Number(link)) },
  };
}

/** The pose a model has in its file, as clips would write it. */
function restPose({ bones, boneOf, own }) {
  const pose = { rotations: new Float32Array(bones * 4), positions: new Float32Array(bones * 3), scales: null };
  const turn = [0, 0, 0, 1];
  for (let i = 0; i < bones; i += 1) pose.rotations[i * 4 + 3] = 1;
  boneOf.forEach((bone, frame) => {
    if (bone < 0) return;
    pose.rotations.set(turnOf(turn, own[frame]), bone * 4);
    pose.positions.set(own[frame].subarray(12, 15), bone * 3);
  });
  return pose;
}

const layouts = new WeakMap();

/**
 * What a model is made of, worked out once for each file: its `parts` (clumps) with their frames,
 * all `meshes` of all parts in the order of the file, and `nodes`, which finds a frame by its HAnim id.
 */
export function layoutOf(model) {
  if (layouts.has(model)) return layouts.get(model);
  const parts = model.clumps.map((clump) => readPart(clump, model.clumps));
  for (const part of parts) part.rest = restPose(part);
  const nodes = new Map();
  model.clumps.forEach(({ frames }, part) => frames.forEach(({ bone }, frame) => {
    if (bone !== null && !nodes.has(bone)) nodes.set(bone, { part, frame });
  }));
  const meshes = model.clumps.flatMap(({ atomics, frames }, part) => (
    atomics.map(({ frame }) => ({ part, frame, node: frames[frame].bone }))));
  const layout = { parts, nodes, meshes };
  layouts.set(model, layout);
  return layout;
}

/**
 * Where a frame is in the world. `poses` gives a part's pose by its name, or null for the one in the
 * file, and `base` is the matrix of the whole model, or null for the middle of the world.
 */
export function frameMatrix(out, layout, part, frame, poses, base) {
  let { parents, own, boneOf, hangsOn, name } = layout.parts[part];
  let pose = poses.pose(name);
  let at = frame;
  let started = false;
  while (at >= 0) {
    const bone = pose ? boneOf[at] : -1;
    const local = bone < 0 ? own[at] : compose(step, pose.positions, pose.rotations, pose.scales, bone * 3, bone * 4, bone * 3);
    if (started) multiply(out, local, out);
    else out.set(local);
    started = true;
    at = parents[at];
    if (at < 0 && hangsOn) {
      at = hangsOn.frame;
      ({ parents, own, boneOf, hangsOn, name } = layout.parts[hangsOn.part]);
      pose = poses.pose(name);
    }
  }
  return base ? multiply(out, base, out) : out;
}
const step = createMatrix();
