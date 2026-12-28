// `.han` files: curves for colours, transparency and cameras. Times are frames of 1/60 second.

const MAGIC = 0x68616e30; // "0nah"
const VERSION = 1;
const HEADER = 20;
const TRACK_HEADER = 16;
const SPLINE = 2;

/** What a track drives, by the number in the file, and how many numbers that takes. */
const CHANNELS = {
  1: { name: 'color', size: 3 }, // of an atomic, 0 to 1
  2: { name: 'alpha', size: 1 }, // of an atomic
  3: { name: 'position', size: 3 }, // of a frame, in no file
  4: { name: 'cameraPosition', size: 3 },
  5: { name: 'cameraTarget', size: 3 },
  6: { name: 'hitSize', size: 1 }, // of a shape in the `.hat` file
  7: { name: 'hitPoint', size: 3 }, // the same, in no file
};

const viewOf = (data) => (ArrayBuffer.isView(data)
  ? new DataView(data.buffer, data.byteOffset, data.byteLength)
  : new DataView(data));

/** The slope at `t` of the parabola through three keys (0x2859e0, 0x27ddf0). */
function parabolaSlope(times, value, [a, b, c], t) {
  const [ta, tb, tc] = [times[a], times[b], times[c]];
  return (value(a) * (2 * t - tb - tc)) / ((ta - tb) * (ta - tc))
    + (value(b) * (2 * t - ta - tc)) / ((tb - ta) * (tb - tc))
    + (value(c) * (2 * t - ta - tb)) / ((tc - ta) * (tc - tb));
}

/**
 * With three keys or more the game works out the tangents itself and drops those
 * in the file (0x2aa340, 0x2a9e80). A middle key uses the length of the piece
 * after it for both sides.
 */
function smoothTangents({ times, values, size, tangentsIn, tangentsOut }) {
  const last = times.length - 1;
  if (last < 2) return;
  for (let i = 0; i <= last; i += 1) {
    const from = Math.min(Math.max(i - 1, 0), last - 2);
    const piece = Math.min(i, last - 1);
    const length = times[piece + 1] - times[piece];
    for (let k = 0; k < size; k += 1) {
      const value = (key) => values[key * size + k];
      const slope = parabolaSlope(times, value, [from, from + 1, from + 2], times[i]);
      const tangent = Number.isFinite(slope) ? length * slope : 0; // two keys at the same time have none
      tangentsIn[i * size + k] = i === 0 ? 0 : tangent;
      tangentsOut[i * size + k] = i === last ? 0 : tangent;
    }
  }
}

/** A track through keys that a script gives. With two keys it starts and ends softly (0x2e4a90, 0x286340). */
export function createTrack(times, values, size) {
  const track = {
    times, values, size, before: 0, after: 0, tangentsIn: new Float32Array(values.length), tangentsOut: new Float32Array(values.length),
  };
  smoothTangents(track);
  return track;
}

function readTrack(view, at) {
  const kind = view.getUint16(at, true);
  const channel = CHANNELS[view.getUint16(at + 2, true)];
  const count = view.getUint32(at + 4, true);
  if (!channel || (kind !== 1 && kind !== SPLINE)) throw new Error(`unknown curve at ${at}`);
  const { name, size } = channel;
  const spline = kind === SPLINE;
  const stride = 4 + size * 4 * (spline ? 3 : 1);
  const start = at + TRACK_HEADER;
  if (count < 1 || count * stride > view.byteLength - start) throw new Error(`damaged curve at ${at}`);
  const field = (offset, width) => Float32Array.from(
    { length: count * width },
    (_, i) => view.getFloat32(start + Math.floor(i / width) * stride + offset + (i % width) * 4, true),
  );
  const track = {
    channel: name,
    target: view.getUint32(at + 8, true),
    size,
    before: view.getUint8(at + 12), // 0 holds the ends, 1 and 2 repeat; always 0
    after: view.getUint8(at + 13),
    times: field(0, 1),
    values: field(4, size),
    tangentsIn: spline ? field(4 + size * 4, size) : null,
    tangentsOut: spline ? field(4 + size * 8, size) : null,
  };
  if (spline) smoothTangents(track);
  return { track, end: start + count * stride };
}

/** Reads a `.han` file: `{ duration, tracks }`, with `duration` in frames. */
export function readCurves(data) {
  const view = viewOf(data);
  if (view.getUint32(0, true) !== MAGIC || view.getUint32(4, true) !== VERSION) throw new Error('not a curve file');
  const count = view.getUint32(8, true);
  if (count * TRACK_HEADER > view.byteLength - HEADER) throw new Error('damaged curve file');
  const tracks = [];
  let at = view.getUint32(16, true);
  for (let i = 0; i < count; i += 1) {
    const { track, end } = readTrack(view, at);
    tracks.push(track);
    at = end;
  }
  return { duration: view.getFloat32(12, true), tracks };
}

/** Keeps a time between two ends, or wraps it around when the mode is 1 or 2 (0x29d8f0). */
export function limitTime(time, min, max, before = 0, after = 0) {
  if (time > max) return after === 1 || after === 2 ? min + (time % (max - min)) : max;
  if (time < min) return before === 1 || before === 2 ? max + (time % (max - min)) : min;
  return time;
}

/** The key that starts the piece `time` is in. The last piece also covers what comes after it. */
export function findKey(times, time) {
  let low = 0;
  let high = Math.max(times.length - 2, 0);
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (times[middle] <= time) low = middle;
    else high = middle - 1;
  }
  return low;
}

/**
 * The value at `frame`, written to `out`: 1 or 3 numbers. `duration` is the
 * file's. A track that ends before that runs on past its last key (0x28f6e0,
 * 0x28f870, 0x28fad0, 0x28fcc0).
 */
export function sampleCurve(track, frame, duration, out = new Float32Array(track.size)) {
  const { times, values, size, tangentsIn, tangentsOut } = track;
  const time = limitTime(frame, times[0], duration, track.before, track.after);
  const key = findKey(times, time);
  const next = Math.min(key + 1, times.length - 1);
  const length = times[next] - times[key];
  const u = length === 0 ? 0 : (time - times[key]) / length;
  for (let k = 0; k < size; k += 1) {
    const a = values[key * size + k];
    const b = values[next * size + k];
    out[k] = tangentsIn
      ? a * (u - 1) ** 2 * (2 * u + 1) + b * u * u * (3 - 2 * u)
        + tangentsOut[key * size + k] * u * (1 - u) ** 2 + tangentsIn[next * size + k] * u * u * (u - 1)
      : a * (1 - u) + b * u;
  }
  return out;
}
