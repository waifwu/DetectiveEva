// Moving bones and moving textures: reading the clips in `.rp2` files and posing with them.
//
// The program keeps matrices with the axes in rows and multiplies vectors from the
// left. Its rows are the columns of a three.js matrix, so a rotation from here goes
// into a three.js quaternion as it is (0x135310, 0x290e40).

import { findKey, limitTime } from './curves.mjs';

const CHUNK = { struct: 0x01, animation: 0x1b, groupStart: 0x29, groupEnd: 0x2a, uvAnimations: 0x2b };
const HEADER = 12;
const VERSION = 0x100;
const KEYS = 20; // where the keys start
const NAME = 32;
const CHANNELS = 8;

/** Bones: time, rotation, position, link. The second kind has a scale before the link. */
const PLAIN = 1;
const SCALED = 0x64c8;
/** Textures: time, six numbers, link. */
const UV_MATRIX = 0x1c0;
const UV_TURN = 0x1c1;

const viewOf = (data) => (ArrayBuffer.isView(data)
  ? new DataView(data.buffer, data.byteOffset, data.byteLength)
  : new DataView(data));

const cut = (view, start, size) => {
  if (start + size > view.byteLength) throw new Error(`damaged file: ${size} bytes wanted at ${start}`);
  return new DataView(view.buffer, view.byteOffset + start, size);
};

function* chunksOf(view) {
  for (let at = 0; at < view.byteLength;) {
    const type = view.getUint32(at, true);
    const body = cut(view, at + HEADER, view.getUint32(at + 4, true));
    yield { type, body };
    at += HEADER + body.byteLength;
  }
}

function readText(view, at, size) {
  let text = '';
  for (let i = 0; i < size && view.getUint8(at + i); i += 1) text += String.fromCharCode(view.getUint8(at + i));
  return text;
}

/** The first keys all have time 0, one for each bone. */
function countTracks(view, start, stride, count) {
  let tracks = 0;
  while (tracks < count && view.getFloat32(start + tracks * stride, true) === 0) tracks += 1;
  return tracks;
}

/**
 * Keys are stored in the order they are needed while playing. Each one names the
 * key before it on the same bone. Gives lists of key numbers, one for each bone.
 */
function sortKeys(view, start, stride, count, linkOf) {
  const tracks = Array.from({ length: countTracks(view, start, stride, count) }, (_, i) => [i]);
  const owners = tracks.map((_, i) => i);
  for (let i = tracks.length; i < count; i += 1) {
    const owner = owners[linkOf(i)];
    if (owner === undefined || linkOf(i) !== tracks[owner].at(-1)) throw new Error(`damaged animation: key ${i} is loose`);
    owners.push(owner);
    tracks[owner].push(i);
  }
  return tracks;
}

function readHeader(view) {
  const [version, type, count] = [0, 4, 8].map((at) => view.getUint32(at, true));
  if (version !== VERSION) throw new Error('not an animation');
  return { type, count, duration: view.getFloat32(16, true) };
}

/** `floats(track, offset, size)` collects `size` numbers from every key of a track. */
const collector = (view, start, stride) => (keys, offset, size) => {
  const out = new Float32Array(keys.length * size);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = view.getFloat32(start + keys[Math.floor(i / size)] * stride + offset + (i % size) * 4, true);
  }
  return out;
};

function readBones(view, name) {
  const { type, count, duration } = readHeader(view);
  if (type !== PLAIN && type !== SCALED) throw new Error(`unknown animation type ${type.toString(16)}`);
  const scaled = type === SCALED;
  const stride = scaled ? 48 : 36;
  if (KEYS + count * stride > view.byteLength) throw new Error('damaged animation: keys are missing');
  const linkOf = (key) => Math.floor(view.getInt32(KEYS + (key + 1) * stride - 4, true) / stride); // bytes in the file
  const floats = collector(view, KEYS, stride);
  const tracks = sortKeys(view, KEYS, stride, count, linkOf).map((keys) => ({
    times: floats(keys, 0, 1),
    rotations: floats(keys, 4, 4),
    positions: floats(keys, 20, 3),
    scales: scaled ? floats(keys, 32, 3) : null,
  }));
  return { name, duration, tracks };
}

/**
 * All clips in an `.rp2` file: `[{ name, duration, tracks }]`. A clip moves the
 * model part with exactly the same name (0x2a46b0). Most files hold one, `RootBox`.
 * `duration` and key times are seconds. `tracks` follow the model's bone order.
 */
export function readAnimations(data) {
  const names = [];
  const animations = [];
  for (const { type, body } of chunksOf(viewOf(data))) {
    if (type === CHUNK.groupStart) names.push(readText(body, 4 + HEADER, Math.max(body.byteLength - 4 - HEADER, 0)));
    else if (type === CHUNK.groupEnd) names.pop();
    else if (type === CHUNK.animation) animations.push(readBones(body, names.at(-1) ?? ''));
  }
  return animations;
}

/** How many frames of 1/60 second a file's clips take. It is a whole number in every file. */
export const countFrames = (animations) => Math.round(Math.max(0, ...animations.map(({ duration }) => duration)) * 60);

/** Rotations x, y, z, w. `scales` is null if no clip of the skeleton has them. */
export function createPose(boneCount, scaled = false) {
  const pose = {
    rotations: new Float32Array(boneCount * 4),
    positions: new Float32Array(boneCount * 3),
    scales: scaled ? new Float32Array(boneCount * 3).fill(1) : null,
  };
  for (let i = 0; i < boneCount; i += 1) pose.rotations[i * 4 + 3] = 1;
  return pose;
}

/** Above this the game mixes the numbers directly. */
const NEARLY_SAME = { plain: 0.999, scaled: 0.99 }; // 0x48913c, 0x27f240

/**
 * Turns the short way round (0x135420, 0x27f240). The plain kind is not brought back
 * to length 1, which is off by less than 0.0003.
 */
function mixRotations(a, i, b, j, u, out, k, scaled) {
  let dot = a[i] * b[j] + a[i + 1] * b[j + 1] + a[i + 2] * b[j + 2] + a[i + 3] * b[j + 3];
  const sign = dot < 0 ? -1 : 1;
  dot *= sign;
  let from = 1 - u;
  let to = u;
  if (dot < (scaled ? NEARLY_SAME.scaled : NEARLY_SAME.plain)) {
    const angle = Math.acos(dot);
    from = Math.sin(from * angle) / Math.sin(angle);
    to = Math.sin(to * angle) / Math.sin(angle);
  }
  to *= sign;
  for (let n = 0; n < 4; n += 1) out[k + n] = a[i + n] * from + b[j + n] * to;
  if (!scaled) return;
  const length = Math.hypot(out[k], out[k + 1], out[k + 2], out[k + 3]);
  for (let n = 0; n < 4; n += 1) out[k + n] /= length;
}

function mixVectors(a, i, b, j, u, out, k) {
  for (let n = 0; n < 3; n += 1) out[k + n] = a[i + n] + u * (b[j + n] - a[i + n]);
}

/** The bones at `time`, in seconds. Times outside the clip give its ends (0x2a2c30). */
export function samplePose(animation, time, out) {
  const { tracks, duration } = animation;
  const at = limitTime(time, 0, duration);
  tracks.forEach(({ times, rotations, positions, scales }, bone) => {
    const key = findKey(times, at);
    const next = Math.min(key + 1, times.length - 1);
    const u = next === key ? 0 : (at - times[key]) / (times[next] - times[key]);
    mixRotations(rotations, key * 4, rotations, next * 4, u, out.rotations, bone * 4, scales !== null);
    mixVectors(positions, key * 3, positions, next * 3, u, out.positions, bone * 3);
    if (!out.scales) return;
    if (scales) mixVectors(scales, key * 3, scales, next * 3, u, out.scales, bone * 3);
    else out.scales.fill(1, bone * 3, bone * 3 + 3);
  });
  return out;
}

/** `amount` 0 is `from`, 1 is `to` (0x1a6880 with 0x1358f0 or 0x290ca0). `out` may be one of them. */
export function blendPoses(from, to, amount, out) {
  const scaled = out.scales !== null;
  for (let i = 0; i * 4 < out.rotations.length; i += 1) {
    mixRotations(from.rotations, i * 4, to.rotations, i * 4, amount, out.rotations, i * 4, scaled);
    mixVectors(from.positions, i * 3, to.positions, i * 3, amount, out.positions, i * 3);
    if (scaled) mixVectors(from.scales, i * 3, to.scales, i * 3, amount, out.scales, i * 3);
  }
  return out;
}

export function copyPose(from, to) {
  to.rotations.set(from.rotations);
  to.positions.set(from.positions);
  if (from.scales) to.scales?.set(from.scales);
  else to.scales?.fill(1);
  return to;
}

/** One bone's own matrix, in the order of `Matrix4.elements` in three.js. */
export function boneMatrix(pose, bone, out = new Float32Array(16)) {
  const [x, y, z, w] = pose.rotations.subarray(bone * 4, bone * 4 + 4);
  const [sx, sy, sz] = pose.scales ? pose.scales.subarray(bone * 3, bone * 3 + 3) : [1, 1, 1];
  const [px, py, pz] = pose.positions.subarray(bone * 3, bone * 3 + 3);
  out.set([
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + w * z) * sx, 2 * (x * z - w * y) * sx, 0,
    2 * (x * y - w * z) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + w * x) * sy, 0,
    2 * (x * z + w * y) * sz, 2 * (y * z - w * x) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    px, py, pz, 1,
  ]);
  return out;
}

const multiply = ([ax, ay, az, aw], [bx, by, bz, bw]) => [
  aw * bx + ax * bw + ay * bz - az * by,
  aw * by - ax * bz + ay * bw + az * bx,
  aw * bz + ax * by - ay * bx + az * bw,
  aw * bw - ax * bx - ay * by - az * bz,
];

const normalize = (q) => q.map((n) => n / Math.hypot(...q));

function rotate([x, y, z, w], v) {
  const [a, b, c] = multiply(multiply([x, y, z, w], [...v, 0]), [-x, -y, -z, w]);
  return [a, b, c];
}

/** The bone with this id moves the whole character instead of itself. */
export const ROOT_BONE = 900;
const SAME_TIME = 0.06; // frames

/**
 * Poses the parts of one character, window or place, for a `ClipPlayer`. `parts` are
 * `{ name, bones, root, rest }`: the model part's name, how many bones it has, the number of its
 * bone with the id `ROOT_BONE`, if any, and the pose it has in the model file, for a clip that is
 * mixed with it. Times are frames of 1/60 second.
 */
export class Skeleton {
  #parts;
  #blend = 0;
  #shown = Infinity;
  #last = { position: [0, 0, 0], rotation: [0, 0, 0, 1] };
  // How far the root bone goes in a frame: lately, at the start of the clip, and while it is mixed in.
  #speed = [0, 0, 0];
  #ahead = [0, 0, 0];
  #gliding = [0, 0, 0];

  /** Where the clips have carried the character. Free to change from outside. */
  position = [0, 0, 0];
  rotation = [0, 0, 0, 1];
  scale = [1, 1, 1];

  constructor(parts) {
    this.#parts = parts.map(({ name, bones, root = -1, rest = null }) => ({
      name, root, animation: null, from: null, to: null, moved: false, pose: rest ? copyPose(rest, createPose(bones)) : createPose(bones),
    }));
  }

  pose(name) {
    return this.#parts.find((one) => one.name === name)?.pose;
  }

  /** The same, but null for a part that no clip has touched yet: it is still as in its file. */
  movedPose(name) {
    for (const one of this.#parts) if (one.name === name) return one.moved ? one.pose : null;
    return null;
  }

  /** Starts a clip: all animations of one file. `blend` is how many frames it mixes with the pose before. */
  begin(animations, blend = 0) {
    if (this.#shown < 0) this.#speed = this.#gliding;
    this.#ahead = [0, 0, 0];
    this.#blend = blend;
    this.#shown = Infinity;
    for (const one of this.#parts) {
      one.animation = animations.find(({ name }) => name === one.name) ?? null;
      const bones = one.pose.positions.length / 3;
      // A clip for other bones, like 007/a54/007_004, scrambles the figure in the game. Here it is left out.
      if (one.animation?.tracks.length !== bones) one.animation = null;
      if (!one.animation) continue;
      one.moved = true;
      const scaled = one.animation.tracks[0].scales !== null || one.pose.scales !== null;
      if (scaled && !one.pose.scales) one.pose.scales = new Float32Array(bones * 3).fill(1);
      if (!blend) continue;
      one.from = copyPose(one.pose, createPose(bones, scaled));
      one.to = samplePose(one.animation, 0, createPose(bones, scaled));
      if (one.root < 0) continue;
      const { positions } = samplePose(one.animation, 1 / 60, createPose(bones, scaled));
      this.#ahead = [...positions.subarray(one.root * 3, one.root * 3 + 3)];
    }
  }

  /**
   * Poses everything at `frame` and moves the character (0x2889e0). Modes: `move` adds
   * what the root bone did since the last call, `start` counts from here, `jump` skips the
   * way in between, `end` is `move` at the end of a round, after which the next starts at 0.
   */
  show(frame, mode = 'move') {
    if (mode === 'move' || mode === 'end') {
      if (Math.abs(frame - this.#shown) >= SAME_TIME) this.#pose(frame, true);
    } else {
      this.#pose(frame, false);
    }
    if (mode === 'start' || mode === 'end') this.#last = { position: [0, 0, 0], rotation: [0, 0, 0, 1] };
  }

  /** While a clip is mixed in, the character goes on, from the old speed to the new (0x288110). */
  glide(frames) {
    if (!(this.#shown < 0)) return;
    const u = 1 + this.#shown / this.#blend;
    this.#gliding = this.#speed.map((speed, i) => speed + (this.#ahead[i] - speed) * u);
    this.#carry(this.#gliding.map((speed) => speed * frames));
  }

  #pose(frame, moving) {
    const frames = frame - this.#shown;
    this.#shown = frame;
    for (const { animation, from, to, pose, root } of this.#parts) {
      if (!animation) continue;
      if (frame < 0) blendPoses(from, to, 1 + frame / this.#blend, pose);
      else samplePose(animation, frame / 60, pose);
      if (root >= 0) this.#takeRoot(pose, root, moving ? frames : 0);
    }
  }

  /** The root bone itself stays at 0, unturned and at its own size: the size in the clips doesn't count (0x2889e0, 0x29cea0). */
  #takeRoot({ positions, rotations, scales }, bone, frames) {
    const position = [...positions.subarray(bone * 3, bone * 3 + 3)];
    const rotation = normalize([...rotations.subarray(bone * 4, bone * 4 + 4)]);
    if (frames !== 0) this.#move(position, rotation, frames);
    this.#last = { position, rotation };
    positions.fill(0, bone * 3, bone * 3 + 3);
    rotations.set([0, 0, 0, 1], bone * 4);
    scales?.fill(1, bone * 3, bone * 3 + 3);
  }

  #move(position, rotation, frames) {
    const [x, y, z, w] = this.#last.rotation;
    this.rotation = normalize(multiply(this.rotation, multiply([-x, -y, -z, w], rotation)));
    // The way goes along the new direction, not the one between (0x288bf0 mixes the new one with itself).
    const way = position.map((n, i) => n - this.#last.position[i]);
    this.#speed = way.map((n) => n / frames);
    this.#carry(way);
  }

  #carry(way) {
    this.position = rotate(this.rotation, way.map((n, i) => n * this.scale[i])).map((n, i) => n + this.position[i]);
  }
}

function readUv(view) {
  const { type, count, duration } = readHeader(view);
  if (type !== UV_MATRIX && type !== UV_TURN) throw new Error(`unknown texture animation type ${type.toString(16)}`);
  const stride = 32;
  const start = KEYS + 4 + NAME + CHANNELS * 4;
  if (start + count * stride > view.byteLength) throw new Error('damaged texture animation: keys are missing');
  const floats = collector(view, start, stride);
  const tracks = sortKeys(view, start, stride, count, (key) => view.getUint32(start + (key + 1) * stride - 4, true))
    .map((keys, i) => ({
      channel: view.getUint32(KEYS + 4 + NAME + (i % CHANNELS) * 4, true), // which texture coordinates
      times: floats(keys, 0, 1),
      values: floats(keys, 4, 6),
    }));
  return { name: readText(view, KEYS + 4, NAME), turning: type === UV_TURN, duration, tracks };
}

/**
 * The texture animations of a model: `[{ name, turning, duration, tracks }]`. Takes the whole
 * file or just the chunk 0x2b. Materials name the ones they use (chunk 0x135).
 */
export function readUvAnimations(data) {
  const animations = [];
  for (const { type, body } of chunksOf(viewOf(data))) {
    if (type !== CHUNK.uvAnimations) continue;
    for (const { type: inner, body: one } of chunksOf(body)) if (inner === CHUNK.animation) animations.push(readUv(one));
  }
  return animations;
}

/** Turning: scale, slant and offset, then a turn around the middle of the texture (0x182058). */
function turnMatrix([angle, scaleU, scaleV, slant, u, v]) {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const row = (a, b) => [a * cos - b * sin, a * sin + b * cos];
  const [offsetU, offsetV] = row(u - 0.5, v - 0.5);
  return [...row(scaleU, slant), ...row(0, scaleV), offsetU + 0.5, offsetV + 0.5];
}

/**
 * The texture matrix at `frame`, in 1/60 seconds: `[a, b, c, d, e, f]` with
 * u' = a u + c v + e and v' = b u + d v + f, so `Matrix3.set(a, c, e, b, d, f, 0, 0, 1)` in
 * three.js. `repeat` wraps the time, as in places. Everything else stops at the ends (0x2a6360).
 */
export function sampleUv(animation, frame, { track = 0, repeat = false } = {}) {
  const { times, values } = animation.tracks[track];
  const time = limitTime(frame / 60, 0, animation.duration, 0, repeat ? 2 : 0);
  const key = findKey(times, time);
  const next = Math.min(key + 1, times.length - 1);
  const u = next === key ? 0 : (time - times[key]) / (times[next] - times[key]);
  const mixed = Array.from({ length: 6 }, (_, i) => {
    let way = values[next * 6 + i] - values[key * 6 + i];
    if (animation.turning && i === 0) way -= Math.abs(way) > Math.PI ? Math.sign(way) * 2 * Math.PI : 0;
    return values[key * 6 + i] + u * way;
  });
  return animation.turning ? turnMatrix(mixed) : mixed;
}
