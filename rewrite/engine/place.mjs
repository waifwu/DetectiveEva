// A place: its moving parts, its ground, and what a few places do of their own.

import { copyPose, createPose, samplePose } from '../formats/animation.mjs';
import { sampleCurve } from '../formats/curves.mjs';
import { HIT, Solids, gatherBalls, groundHeight, nodeAround, pierce } from '../formats/hits.mjs';
import { createMatrix, frameMatrix, layoutOf, transform } from './matrix.mjs';

const SWIMMER = 5; // Shinji without clothes
const BUBBLE = 409;
const RING = 419;
const CLOUD = 422;

/** Effects that a place makes by itself, for loading them ahead: number and clips. */
export const PLACE_EFFECTS = {
  7: [{ n: BUBBLE, slots: [1] }],
  10: [{ n: RING, slots: [1, 2] }],
  12: [{ n: RING, slots: [1, 2] }, { n: CLOUD, slots: [1] }],
};

const BOTTOMLESS = 7; // the place without a floor
const NO_FLOOR = -1000000;
/** What slows down things that fly, in kg/m3 and Pa s: air, and the LCL of the bottomless place (0x302420). */
const AIR = { density: 1.2, viscosity: 1.8e-5 };
const LCL = { density: 1000, viscosity: 0.001 };
const AT_REST = { pose: () => null };
const INSIDE = 0.1; // nearer than this, the eye is in a wall (0x2e78f0)
const FEET = [800, 801, 802, 803];
const DOWN = [0, -1, 0];

const matrix = createMatrix();
const spot = [0, 0, 0];
const number = new Float32Array(1);

const between = (random, from, to) => from + (to - from) * random();

/** Thirty bubbles that rise in a round room and come back at the other side (0x3025e0, 0x3028a0, 0x302b60). */
class Bubbles {
  static COUNT = 30;
  static ROOM = { radius: 1000, up: 500, down: 1000, margin: 50 };

  #world;
  #list;

  constructor(world) {
    this.#world = world;
    const { random } = world;
    const { radius, up, down } = Bubbles.ROOM;
    this.#list = Array.from({ length: Bubbles.COUNT }, () => {
      const [y, away, angle] = [(random() - 0.5) * (up + down), random() * radius, random() * 2 * Math.PI];
      return this.#blow([away * Math.sin(angle), y, away * Math.cos(angle)]);
    });
  }

  #blow(place) {
    const { random } = this.#world;
    const bubble = this.#world.makeEffect(BUBBLE);
    bubble.move({ x: place[0], y: place[1], z: place[2] });
    bubble.rotate({ y: random() * 180 });
    bubble.enqueue({ slot: 1, loops: -1, from: random() });
    return bubble;
  }

  update() {
    const { radius, up, down, margin } = Bubbles.ROOM;
    this.#list = this.#list.map((bubble) => {
      const [x, y, z] = bubble.position;
      const away = Math.hypot(x, z);
      let next = null;
      if (y < -(down + margin)) next = [x, y + up + down, z];
      else if (y > up + margin) next = [x, y - up - down, z];
      else if (away > radius + margin) next = [x, y, z].map((part, i) => (i === 1 ? part : (part * (2 * radius - away)) / -away));
      if (!next) return bubble;
      bubble.gone = true;
      return this.#blow(next);
    });
  }

  leave() {
    for (const bubble of this.#list) bubble.gone = true;
  }
}

/**
 * Shinji is always in the middle of the bubbles. When a script or a clip moves him, he goes back
 * there, and all others and the bubbles go as far with him (0x302d60). In a fight it is whoever is played.
 */
class Middle {
  #world;

  constructor(world) {
    this.#world = world;
  }

  update() {}

  center() {
    const { characters, player } = this.#world;
    const swimmer = player ?? characters.find(({ kind, n }) => kind === 'person' && n === SWIMMER);
    if (!swimmer?.position.some(Boolean)) return;
    const [x, y, z] = swimmer.position;
    for (const one of characters) {
      if (one.kind !== 'simple') one.move({ x: one.position[0] - x, y: one.position[1] - y, z: one.position[2] - z });
    }
  }
}

/** Rings where feet go through the water (0x302f70). */
class Water {
  static ABOVE = 150;

  #world;
  #place;
  #wet = new WeakMap(); // character -> which feet are under water, as bits

  constructor(world, place) {
    this.#world = world;
    this.#place = place;
  }

  update() {
    const { characters } = this.#world;
    const count = characters.length; // the rings are added to the same list
    for (let i = 0; i < count; i += 1) if (characters[i].wades) this.#check(characters[i]);
  }

  #check(character) {
    const [x, y, z] = character.position;
    const depth = pierce(this.#place.hits, [x, y + Water.ABOVE, z], DOWN, HIT.water, this.#place.frames)?.near ?? null;
    const level = depth === null ? -Infinity : y + Water.ABOVE - depth;
    if (depth !== null) character.inWater = y <= level; // its steps sound different (0x2df5e0)
    const before = this.#wet.get(character) ?? 0;
    let wet = 0;
    for (let foot = 0; y <= level && foot < FEET.length; foot += 1) {
      if (!character.nodePosition(spot, FEET[foot])) continue;
      const bit = 1 << foot;
      if (spot[1] < level) wet |= bit;
      if ((wet & bit) !== (before & bit)) this.#ring(character, foot, level);
    }
    this.#wet.set(character, wet);
  }

  #ring(character, foot, level) {
    const ring = this.#world.makeEffect(RING, { once: true });
    ring.move({ x: spot[0], y: level, z: spot[2] });
    ring.turnLike(character.turn);
    ring.enqueue({ slot: foot % 2 === 1 ? 2 : 1 });
  }
}

/** A cloud high up, now and then (0x303680, numbers from prm/cmnparam.hpd +0x118). */
class Clouds {
  static EVERY = { time: 1000, more: 200, delay: 30 };
  static SKY = { near: 2500, far: 5000, low: 4200, high: 4400, offset: 400 };

  #world;
  #next = 0;
  #delay = -1;
  #center = [0, 0, 0];

  constructor(world) {
    this.#world = world;
  }

  update(dt) {
    const { random } = this.#world;
    const { EVERY, SKY } = Clouds;
    this.#next -= dt;
    if (this.#next <= 0) {
      this.#next = EVERY.time + random() * EVERY.more;
      this.#delay = random() * EVERY.delay;
      const [angle, away] = [random() * 2 * Math.PI, between(random, SKY.near, SKY.far)];
      this.#center = [away * Math.sin(angle), between(random, SKY.low, SKY.high), away * Math.cos(angle)];
    }
    if (this.#delay < 0) return;
    this.#delay -= dt;
    if (this.#delay <= 0) this.#gather();
  }

  #gather() {
    const { random } = this.#world;
    this.#delay = -1;
    const [way, angle, tilt] = [random() * Clouds.SKY.offset, random() * 2 * Math.PI, random() * 2 * Math.PI];
    const [x, y, z] = this.#center;
    const flat = way * Math.cos(angle);
    const cloud = this.#world.makeEffect(CLOUD, { once: true });
    cloud.move({ x: x + way * Math.sin(angle), y: y - flat * Math.sin(tilt), z: z + flat * Math.cos(tilt) });
    const size = (1 + random()) * 100;
    cloud.resize({ x: size, y: size, z: size });
    cloud.enqueue({ slot: 1 });
  }
}

const EXTRAS = { 7: [Bubbles, Middle], 10: [Water], 12: [Water, Clouds] };

/** Reads how a moving part goes round: `animstart`, `animend` and `animhalt` in the notes of its frames (0x304520). */
function readRound(animation, notes) {
  const note = (name) => {
    const text = notes.find((one) => one[name] !== undefined)?.[name];
    return text === undefined ? undefined : Number(text);
  };
  const start = note('animstart') ?? 0;
  const end = note('animend') ?? animation.duration * 60;
  return { start, length: note('animhalt') ? 0 : Math.max(end - start, 0) };
}

/** The time of a part that a script or a fight has taken over, in frames (0x3022a0, 0x3022f0). */
class Clock {
  #from;
  #to;
  #loops;

  /** `loops`: how often it starts again after the first time, -1 for ever. */
  constructor({ from, to, loops, speed }) {
    this.time = from;
    this.speed = speed;
    this.#from = from;
    this.#to = to;
    this.#loops = loops;
    this.stands = false;
  }

  update(dt) {
    if (this.stands) return;
    this.time += this.speed * dt;
    while (this.time > this.#to) {
      if (this.#loops === 0 || this.#to <= this.#from) {
        this.time = this.#to;
        this.stands = true;
        return;
      }
      this.time -= this.#to - this.#from;
      if (this.#loops > 0) this.#loops -= 1;
    }
  }
}

export class Place {
  #world;
  #layout = null;
  #parts = new Map(); // name -> what moves in the part
  #extras = null;
  #rails = null; // handles of the files, once a fight wants them

  /** Frames since it was made. The moving textures follow it. */
  time = 0;
  /** What characters run into, once it is there. */
  walls = null;
  /** From the `.han` file, as in `Character`. */
  materials = new Map();

  /** Number 0 is no model, only a camera. `halted` stops all that moves in it. */
  constructor(world, n, { key, halted = false }) {
    const { assets } = world;
    this.#world = world;
    this.n = n;
    this.key = key;
    this.halted = halted;
    this.model = n > 0 ? assets.place(n) : null;
    this.curves = n > 0 ? assets.placeCurves(n) : null;
    this.shapes = n > 0 ? assets.placeHits(n) : null;
    this.floor = n === BOTTOMLESS ? NO_FLOOR : 0;
    this.air = n === BOTTOMLESS ? LCL : AIR;
  }

  get loading() {
    return [this.model, this.curves, this.shapes].some((handle) => handle && !handle.ready) || this.#layingRails;
  }

  get hits() {
    return this.shapes?.data ?? null;
  }

  /** The pose of the part of that name now, or null if it doesn't move. */
  pose(name) {
    const part = this.#parts.get(name);
    if (!part) return null;
    const frame = this.#frameOf(part);
    if (part.shown !== frame) {
      part.shown = frame;
      samplePose(part.animation, frame / 60, part.pose);
    }
    return part.pose;
  }

  /** `part` is the name of a part, if only that one is meant. */
  nodeMatrix(out, id, part = null) {
    if (!this.#layout) return null;
    if (part === null) {
      const node = this.#layout.nodes.get(id);
      return node ? frameMatrix(out, this.#layout, node.part, node.frame, this, null) : null;
    }
    const at = this.#layout.parts.findIndex(({ name }) => name === part);
    const frame = at < 0 ? -1 : this.model.data.clumps[at].frames.findIndex(({ bone }) => bone === id);
    return frame < 0 ? null : frameMatrix(out, this.#layout, at, frame, this, null);
  }

  nodePosition(out, id, part = null) {
    return this.nodeMatrix(matrix, id, part) ? transform(out, matrix, 0, 0, 0) : null;
  }

  frames = (id) => this.nodeMatrix(matrix, id);

  /** The same before any clip has moved them. */
  #framesAtRest = (id) => {
    const node = this.#layout?.nodes.get(id);
    return node ? frameMatrix(matrix, this.#layout, node.part, node.frame, AT_REST, null) : null;
  };

  /** The highest ground under a point, or the floor. */
  ground(x, y, z) {
    return groundHeight(this.hits, x, y, z, this);
  }

  placeWalls() {
    this.walls?.place(this.frames);
  }

  // For the fights

  /** Starts to load the ways of the camera, which cutscenes don't use: `railcam01.han` and on until one is missing (0x2e35b0). */
  layRails() {
    if (this.n > 0) this.#rails ??= [this.#world.assets.placeRail(this.n, 1)];
  }

  /** The curves in them. */
  get rails() {
    return (this.#rails ?? []).filter(({ data }) => data).map(({ data }) => data);
  }

  get #layingRails() {
    if (!this.#rails) return false;
    while (this.#rails.at(-1).data) this.#rails.push(this.#world.assets.placeRail(this.n, this.#rails.length + 1));
    return !this.#rails.at(-1).ready;
  }

  /** What the ground around a point wants of the camera, `{ rail, time }`, or null. */
  railZone(point) {
    return nodeAround(this.hits, point, HIT.railZone, this.frames)?.zone ?? null;
  }

  /** The eye, or if it is in a wall for cameras, where the way to the target leaves that wall (0x2e2950). */
  outOfCameraWall(eye, target) {
    const way = target.map((part, i) => part - eye[i]);
    const length = Math.hypot(...way);
    if (!(length > 0)) return eye;
    const ahead = way.map((part) => part / length);
    const wall = pierce(this.hits, eye, ahead, HIT.cameraWall, this.frames, ({ near }) => near < INSIDE);
    return wall ? eye.map((part, i) => part + ahead[i] * wall.far) : eye;
  }

  /** The first wall in the file that a ray meets, `{ near, far }`, or null. `way` has the length 1. */
  wallOn(from, way) {
    return pierce(this.hits, from, way, HIT.wall, this.frames);
  }

  /** Whether there is a wall less than `distance` ahead, or anywhere ahead (0x301e40). */
  wallAhead(from, way, distance = Infinity) {
    return (this.wallOn(from, way)?.near ?? Infinity) < distance;
  }

  /**
   * Plays a part from one frame to another, by itself to its end, once and `loops` times more; -1 is for ever.
   * It keeps the speed it had, if none is given. False if there is no such part (0x2ead70, 0x3022a0).
   */
  playPart(name, { from = 0, to = -1, loops = 0, speed } = {}) {
    const part = this.#partOf(name);
    if (!part) return false;
    part.clock = new Clock({
      from, to: to < 0 ? part.animation.duration * 60 : to, loops, speed: speed ?? part.clock?.speed ?? 1,
    });
    return true;
  }

  /** The part stays as it is now. */
  haltPart(name) {
    const part = this.#partOf(name);
    if (!part) return false;
    const from = this.#frameOf(part);
    part.clock ??= new Clock({ from, to: from, loops: 0, speed: 1 });
    part.clock.stands = true;
    return true;
  }

  /** Whether a part has come to its end or was halted. */
  partStands(name) {
    return this.#partOf(name)?.clock?.stands ?? false;
  }

  /** The frame that a part is at, or null. */
  partTime(name) {
    const part = this.#partOf(name);
    return part ? this.#frameOf(part) : null;
  }

  #partOf(name) {
    if (!this.#extras && !this.loading) this.#setUp();
    return this.#parts.get(name) ?? null;
  }

  update(dt) {
    if (this.loading) return;
    if (this.#extras) this.time += this.halted ? 0 : dt;
    else this.#setUp();
    for (const { clock } of this.#parts.values()) clock?.update(dt);
    this.#color();
    for (const extra of this.#extras) extra.update(dt);
  }

  /** Once all characters stand where they want to (order 6900). */
  center() {
    for (const extra of this.#extras ?? []) extra.center?.();
  }

  /** Takes along what only lives in this place. */
  leave() {
    for (const extra of this.#extras ?? []) extra.leave?.();
  }

  #setUp() {
    if (this.model?.data) {
      this.#layout = layoutOf(this.model.data);
      for (const { name, bones, rest, notes } of this.#layout.parts) {
        const animation = this.model.data.animations.find((one) => one.name === name);
        if (animation?.tracks.length !== bones) continue;
        const pose = copyPose(rest, createPose(bones, animation.tracks[0]?.scales !== null));
        this.#parts.set(name, { animation, pose, round: readRound(animation, notes), clock: null, shown: -1 });
      }
    }
    if (this.hits) this.walls = new Solids(this.hits, HIT.wall);
    if (this.hits?.roots.length) gatherBalls(this.hits.roots, this.#framesAtRest);
    this.#extras = (EXTRAS[this.n] ?? []).map((Extra) => new Extra(this.#world, this));
  }

  #frameOf({ round: { start, length }, clock }) {
    if (clock) return clock.time;
    return length > 0 ? start + (this.time % length) : start;
  }

  /** Curves run with the part their node is in (0x3022a0). */
  #color() {
    const curves = this.curves?.data;
    if (!curves || !this.#layout) return;
    for (const track of curves.tracks) {
      if (track.channel !== 'color' && track.channel !== 'alpha') continue;
      const node = this.#layout.nodes.get(track.target);
      const part = node && this.#parts.get(this.#layout.parts[node.part].name);
      const frame = this.#frameOf(part ?? { round: { start: 0, length: curves.duration }, clock: null });
      if (!this.materials.has(track.target)) this.materials.set(track.target, { color: null, alpha: null });
      const look = this.materials.get(track.target);
      if (track.channel === 'color') look.color = sampleCurve(track, frame, curves.duration, look.color ?? [1, 1, 1]);
      else [look.alpha] = sampleCurve(track, frame, curves.duration, number);
    }
  }
}
