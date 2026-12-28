// What the windows over a fight work out: bars, digits, places. No page and no windows in here, so it runs in tests.
// Places are pixels of the 640x480 picture, x right and y down. Addresses are the original's.

const RADIAN = Math.PI / 180;

const within = (value, least, most) => Math.min(most, Math.max(least, value));

/** The HP bar of window 001 (0x343e70). A hit cuts it off at once, a heal fills it in ten steps. */
export class HealthBar {
  #last = null; // the ratio of the step before
  #rest = 0; // how much of a rise is still to come, 1 to 0
  #rise = 0;
  #next = 0;

  /** The four red pieces: what was lost, `[from, to]` of the bar, fading. Alpha 0: not to be seen. */
  pieces = Array.from({ length: 4 }, () => ({ from: 0, to: 0, alpha: 0 }));
  /** How much of the green bar shows. */
  green = 1;

  /** `ratio`: HP by the most there can be. True if points were lost. */
  step(ratio) {
    this.#last ??= ratio; // in the original the bar stays full until the HP change for the first time
    const isHit = ratio < this.#last;
    if (isHit) this.#hit(ratio);
    else this.#grow(ratio);
    for (const piece of this.pieces) piece.alpha = Math.max(0, piece.alpha - 0.01);
    this.#last = ratio;
    return isHit;
  }

  /** 0x343b90 */
  #hit(ratio) {
    this.green = ratio;
    Object.assign(this.pieces[this.#next], { from: ratio, to: this.#last, alpha: 1 });
    this.#next = (this.#next + 1) % this.pieces.length;
    this.#rest = 0;
  }

  /** 0x343d70 */
  #grow(ratio) {
    if (ratio !== this.#last) {
      this.#rest = 1;
      this.#rise = ratio - this.#last;
    }
    this.#rest = Math.max(this.#rest - 0.1, 0);
    this.green = ratio - this.#rise * this.#rest;
  }
}

/** 0.431 is shown as 043.10: the five digits (0x343560). */
export const syncDigits = (value) => [...String(Math.trunc(value * 10000)).padStart(5, '0').slice(-5)].map(Number);

/** The upper half of the blade beside the number, which turns above 100 % (0x343560). */
export class SyncBlade {
  #now = 0;

  /** The turn in radians, or null: then its clip has it. `isFree`: the window has opened. */
  step(value, isFree) {
    if (!(value > 1 && isFree)) return null;
    const goal = Math.min(value - 1, 1);
    this.#now = goal - this.#now > 0.01 ? this.#now + 0.01 : goal; // up slowly, down at once
    return (this.#now * Math.PI) / 2;
  }
}

/**
 * Where a point of the world is in the picture, `[x, y]`, or null behind the camera (0x27d490). As scene-view.mjs aims:
 * `fov` is no angle, half the width one unit away is its arctangent (0x11c3c0).
 */
export function projectPoint({ eye, target, roll = 0, fov }, point) {
  const unit = (v) => {
    const length = Math.hypot(...v) || 1;
    return v.map((part) => part / length);
  };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const ahead = unit(target.map((to, i) => to - eye[i]));
  const right = unit(cross(ahead, [0, 1, 0]));
  const up = cross(right, ahead);
  const way = point.map((part, i) => part - eye[i]);
  const depth = dot(way, ahead);
  if (depth <= 0) return null;
  const half = Math.atan(fov * RADIAN) * depth;
  const [x, y] = [dot(way, right) / half, dot(way, up) / half];
  const [cos, sin] = [Math.cos(roll), Math.sin(roll)];
  return [320 + 320 * (x * cos - y * sin), 240 - 320 * (x * sin + y * cos)];
}

/** What a mark hangs over: 0.7 of the height of somebody with legs, half of a thing's (0x305cb0). */
export const markedPoint = ({ position: [x, y, z], height, type }) => [x, y + height * (type >= 4 ? 0.7 : 0.5), z];

const RADAR = { scale: 17.391304, edge: 172.5 - 60 };

/** Which way is up on the radar: the angle of what the camera sees. */
const headingOf = ({ eye, target }) => Math.atan2(target[0] - eye[0], target[2] - eye[2]);

/**
 * A place on the radar, `[right, down]` from its middle in its own units, up being where the camera looks (0x347dd0).
 * What is too far away stays on the edge.
 */
export function onRadar(camera, from, place) {
  const a = Math.PI - headingOf(camera);
  const [sin, cos] = [Math.sin(a), Math.cos(a)];
  const [x, z] = [(place[0] - from[0]) / RADAR.scale, (place[2] - from[2]) / RADAR.scale];
  const [right, down] = [x * cos + z * sin, z * cos - x * sin];
  const over = Math.max(Math.abs(right), Math.abs(down)) / RADAR.edge;
  return over > 1 ? [right / over, down / over] : [right, down];
}

/** The turn of the arrow on the radar, clockwise from up: where somebody looks who faces -z at yaw 0. */
export const arrowTurn = (camera, yaw) => {
  const turn = headingOf(camera) - (yaw + Math.PI);
  return Math.atan2(Math.sin(turn), Math.cos(turn));
};

/** The pin on the scale of window 006, in its own units to the right of the middle (0x346410). `way` of `limit` is done. */
export const pinPlace = (way, limit) => {
  const r = within(way / limit, 0, 1);
  return { x: -232 * (r - 0.5), isLate: r > 0.9 };
};
