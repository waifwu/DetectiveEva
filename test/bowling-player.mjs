// A player for the tests of the bowling: he looks at the fight and decides each step what the controller holds, like
// the one in `fight-player.mjs`. He knows the streets. In fight 10 he takes hold of what lies there, in 21 he runs to
// Unit 02, and in 11 he carries the hammer to the next free lane and throws it at the pins that still stand.

import { STATE } from '../engine/battle/states.mjs';
import { HIT, castRay } from '../formats/hits.mjs';
import { stickAlong } from './fight-player.mjs';

const [LYING, UNIT02, HAMMER] = [316, 317, 302];
const FACES = 0.35; // radians
const BEAT = 14; // steps between two presses
const REACH = { [HAMMER]: 150, [LYING]: 130 }; // cm, for her hands
const PATIENCE = 70; // steps for the clip of grabbing
const RANGE = { near: 1130, far: 1500 }; // cm: nearer than 1000 the pins strike first
const AIMED = 0.012; // radians
const READY = 50; // steps for the throwing stance
const TURN = 0.0175; // radians in a step
const HEAD = { y: 60, radii: [150, 110, 80] }; // cm: the hammer leaves her hands on the left, so the first is best
const BODY = { slim: 40, wide: 70 }; // cm: with the hammer she hangs at corners
const LOOKS = 40; // steps between two looks at the map
const ROOM = 60; // cm, to squeeze through between the pins
const HANGS = 20; // cm: if she has come no further since then

const flat = ([ax, , az], [bx, , bz]) => Math.hypot(ax - bx, az - bz);

const CELL = 50; // cm
const [LEFT, TOP, WIDE, HIGH] = [-3300, -4300, 120, 160]; // of place 2
const NOT_YET = -2;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const CORNERS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

const AROUND = Array.from({ length: 81 }, (_, i) => [(i % 9) - 4, Math.floor(i / 9) - 4]).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));

/** How far it is to the nearest wall. The question that the fight itself asks a place gets the first one in the file. */
const toWall = ({ hits, frames }, from, way) => castRay(hits, from, way, HIT.wall, frames) ?? Infinity;

/** Whether something so wide gets from there to there. */
function isFree(place, [ax, , az], [bx, , bz], radius) {
  const length = Math.hypot(bx - ax, bz - az);
  if (length === 0) return true;
  const [x, z] = [(bx - ax) / length, (bz - az) / length];
  return [-radius, 0, radius].every((off) => toWall(place, [ax - z * off, HEAD.y, az + x * off], [x, 0, z]) >= length);
}

/** How far a way passes by a place. */
function beside([ax, , az], [bx, , bz], [x, , z]) {
  const [wx, wz] = [bx - ax, bz - az];
  const part = Math.max(0, Math.min(1, ((x - ax) * wx + (z - az) * wz) / (wx * wx + wz * wz || 1)));
  return Math.hypot(ax + wx * part - x, az + wz * part - z);
}

/** Where she can walk in place 2, in squares. */
class Streets {
  #place;
  #room; // from each square to the nearest wall
  body = BODY.slim;

  constructor(place) {
    this.#place = place;
    this.#room = Array.from({ length: WIDE * HIGH }, (_, i) => (
      Math.min(...[...SIDES, ...CORNERS].map(([x, z]) => toWall(place, [this.placeOf(i)[0], HEAD.y, this.placeOf(i)[2]], [x / Math.hypot(x, z), 0, z / Math.hypot(x, z)])))));
  }

  #isFree(i) { return this.#room[i] >= this.body; }

  placeOf(i) { return [LEFT + (i % WIDE) * CELL, 0, TOP + Math.floor(i / WIDE) * CELL]; }

  #indexOf([x, , z]) {
    const [i, j] = [Math.round((x - LEFT) / CELL), Math.round((z - TOP) / CELL)];
    const around = AROUND.map(([a, b]) => (j + b) * WIDE + i + a);
    return around.find((k) => this.#isFree(k)) ?? around[0];
  }

  /**
   * From a place on: for each square the one before it, in the order in which they are reached. It doesn't go nearer than
   * `room` to one of the `pins`, unless she already stands there.
   */
  reach(from, pins, room) {
    const start = this.#indexOf(from);
    const isIn = (place) => pins.some((at) => flat(at, place) < room);
    const wasIn = new Uint8Array(WIDE * HIGH);
    wasIn[start] = isIn(from) ? 1 : 0;
    const before = new Int32Array(WIDE * HIGH).fill(NOT_YET);
    before[start] = -1;
    const queue = [start];
    const isOpen = (i, x, z) => i % WIDE + x >= 0 && i % WIDE + x < WIDE && this.#isFree(i + x + z * WIDE);
    for (const i of queue) for (const [x, z] of [...SIDES, ...CORNERS]) {
      const next = i + x + z * WIDE;
      if (before[next] !== NOT_YET || !isOpen(i, x, z) || !isOpen(i, x, 0) || !isOpen(i, 0, z)) continue;
      wasIn[next] = isIn(this.placeOf(next)) ? 1 : 0;
      if (wasIn[next] && !wasIn[i]) continue;
      before[next] = i;
      queue.push(next);
    }
    return { before, queue, pins, room };
  }

  /** The next corner on the way to `goal`, or as near to it as she gets. */
  next(from, goal, pins, hangs) {
    const way = this.reach(from, pins, ROOM);
    const { queue } = way;
    const i = queue.reduce((best, k) => (flat(this.placeOf(k), goal) < flat(this.placeOf(best), goal) ? k : best));
    return i === queue[0] || flat(from, goal) < CELL * 2 ? goal : this.cornerOf(way, from, i, hangs);
  }

  /** Of the squares beside a place. */
  #roomiest([x, , z]) {
    const [i, j] = [Math.round((x - LEFT) / CELL), Math.round((z - TOP) / CELL)];
    const around = AROUND.map(([a, b]) => (j + b) * WIDE + i + a).filter((k) => isFree(this.#place, [x, 0, z], this.placeOf(k), 0));
    if (around.length === 0) return null;
    return this.placeOf(around.reduce((best, k) => (this.#room[k] > this.#room[best] ? k : best)));
  }

  /** The last square on the way to number `i` that she can go to straight on, or a near one if she hangs at a corner. */
  cornerOf({ before, pins, room }, from, i, hangs) {
    const path = [];
    for (let k = i; k >= 0; k = before[k]) path.unshift(k);
    const near = Math.min(2, path.length - 1);
    if (hangs) return this.#roomiest(from) ?? this.placeOf(path[near]);
    const isOpen = (to) => isFree(this.#place, from, to, this.body) && pins.every((pin) => beside(from, to, pin) > Math.min(room, flat(from, pin)) - CELL / 2);
    return this.placeOf(path[Math.max(near, path.findLastIndex((k) => isOpen(this.placeOf(k))))]);
  }
}

export class BowlingPlayer {
  #arena;
  #streets;
  #steps = 0;
  #corner = null;
  #stood = [0, 0, 0]; // where she was at the last look
  #hangs = false;
  #lane = HEAD.radii[0]; // the best one that there is now
  #goal = null; // the square from which he means to throw
  #grabs = 0; // steps since he has reached out
  #ready = 0; // steps since she stands to throw

  /** `error`: radians by which he aims beside the pins. `aimed`: how near to that is near enough, more for keys. */
  constructor(arena, { error = () => 0, aimed = AIMED } = {}) {
    this.#arena = arena;
    this.aimed = aimed;
    this.#streets = new Streets(arena.place);
    this.error = error;
  }

  /** What `Pad.set` takes. */
  next() {
    const { player, fight } = this.#arena;
    this.#steps += 1;
    if (player.state === STATE.down) return this.#press('square');
    if (fight.bowling.strike.hasRay && player.held?.n !== HAMMER) return { circle: 1 }; // the ray takes 9 points, or 1
    if (fight.id === 10) return this.#take(LYING);
    if (fight.id === 21) return this.#goTo(this.#arena.find(UNIT02, -1).position);
    if (fight.bowling.ballInFlight) return {};
    return player.held?.n === HAMMER ? { r2: 1, ...this.#bowl(fight.bowling) } : this.#take(HAMMER);
  }

  #press(button) { return this.#steps % BEAT === 0 ? { [button]: 1 } : {}; }

  #take(n) {
    const { player, characters } = this.#arena;
    const thing = characters.find((one) => one.n === n);
    this.#ready = 0;
    if (this.#goal !== null) this.#corner = null;
    this.#goal = null;
    if (this.#grabs > 0) {
      this.#grabs = this.#grabs < PATIENCE ? this.#grabs + 1 : 0;
      return this.#grabs ? { r2: 1 } : {};
    }
    if (!thing) return {};
    if (flat(player.position, thing.position) > REACH[n]) return this.#goTo(thing.position);
    if (Math.abs(this.#turnTo(thing.position)) > FACES) return this.#runTo(thing.position);
    this.#grabs = 1;
    return { r2: 1 };
  }

  #turnTo([x, , z]) {
    const { player: { position, yaw } } = this.#arena;
    const off = Math.atan2(position[0] - x, position[2] - z) - yaw;
    return Math.atan2(Math.sin(off), Math.cos(off));
  }

  #runTo([x, , z]) {
    const { player: { position } } = this.#arena;
    return stickAlong(this.#arena, [x - position[0], z - position[2]]);
  }

  /** Whether it is time for another look at the map. */
  #looks() {
    const { player: { position } } = this.#arena;
    const isThere = !this.#corner || flat(position, this.#corner) < CELL / 2;
    if (!isThere && this.#steps % LOOKS > 0) return false;
    this.#hangs = !isThere && flat(position, this.#stood) < HANGS;
    this.#stood = [...position];
    return isThere || this.#hangs || this.#steps % (LOOKS * 5) === 0;
  }

  /** Along the streets. */
  #goTo(goal) {
    const { player, fight } = this.#arena;
    if (this.#looks()) {
      this.#streets.body = BODY.slim;
      const pins = fight.bowling.pins.filter(({ down }) => !down).map(({ position }) => position);
      this.#corner = this.#streets.next(player.position, goal, pins, this.#hangs);
    }
    return this.#runTo(this.#corner);
  }

  #bowl(bowling) {
    if (this.#grabs > 0) this.#corner = null;
    this.#grabs = 0;
    const { player: { position }, place } = this.#arena;
    const standing = bowling.pins.filter((pin) => !pin.down).map((pin) => pin.position);
    const aim = [0, 1, 2].map((i) => standing.reduce((sum, at) => sum + at[i], 0) / standing.length);
    if (this.#ready > 0) return this.#throwAt(aim);
    const away = (from) => Math.min(...standing.map((at) => flat(from, at)));
    const isGood = (from, radius) => away(from) > RANGE.near && away(from) < RANGE.far && isFree(place, from, aim, radius);
    if (this.#looks()) {
      const streets = this.#streets;
      streets.body = BODY.wide;
      const way = streets.reach(position, standing, RANGE.near);
      const isStill = (k) => way.before[k] !== NOT_YET && isGood(streets.placeOf(k), this.#lane);
      let i = away(position) < RANGE.near ? way.queue.find((k) => away(streets.placeOf(k)) > RANGE.near) : undefined;
      if (i === undefined && this.#goal !== null && isStill(this.#goal)) i = this.#goal;
      for (const radius of i === undefined ? HEAD.radii : []) {
        this.#lane = radius;
        i = way.queue.find((k) => isGood(streets.placeOf(k), radius));
        if (i !== undefined) break;
      }
      this.#goal = i ?? null;
      i ??= way.queue.reduce((best, k) => (away(streets.placeOf(k)) < away(streets.placeOf(best)) ? k : best)); // to wait there
      this.#corner = streets.cornerOf(way, position, i, this.#hangs);
    }
    if (!isGood(position, this.#lane)) return this.#runTo(this.#corner);
    this.#ready = 1;
    this.#goal = null;
    this.#corner = null;
    return { square: 1 };
  }

  #throwAt(aim) {
    this.#ready += 1;
    if (this.#ready < READY) return {};
    const off = this.#turnTo(aim) + this.error();
    if (Math.abs(off) > this.aimed) return { lx: Math.max(-1, Math.min(1, -off / TURN)) };
    return this.#ready % 2 ? { square: 1 } : {};
  }
}
