// The cameras of the fights. A goal gives the next eye and target from the present ones: what the camera
// shows is all that most of them remember, also in the middle of a blend (0x2e1d20). Lengths in cm.
//
// A subject is a character, or anything with `position`, `turn` and `height`; what flies has `flyer` and
// `hoverHeight`, what is thrown has `velocity`. `cmn(at)` gives the numbers of prm/cmnparam.hpd.

import { sampleCurve } from '../../formats/curves.mjs';
import { Camera } from '../camera.mjs';
import { compose, createMatrix, degreesOf, transform } from '../matrix.mjs';
import { wrap } from './turns.mjs';

const RADIAN = Math.PI / 180;
const BLEND = 60; // steps, if a script gives none

const mix = (from, to, amount) => from.map((part, i) => part + (to[i] - part) * amount);
const minus = (a, b) => a.map((part, i) => part - b[i]);
/** From `start`, `way` times `amount` on. */
const along = (start, way, amount) => start.map((part, i) => part + way[i] * amount);
const flat = ([x, , z]) => Math.hypot(x, z);
const angleOf = ([x, , z]) => Math.atan2(x, z);
const yawOf = ({ turn }) => degreesOf(turn).y * RADIAN;
const soft = (r) => r * r * (3 - 2 * r);

// Rails

const NEAR_ENOUGH = 0.5;
const PIECES = 9;
const ZONE_TIME = 30;
const MOST_ZONE_TIME = 1200;

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function nearestOf(points, place) {
  let nearest = 0;
  let least = distance(points[0], place);
  for (let i = 1; i < points.length; i += 1) {
    const away = distance(points[i], place);
    if (away < least) [nearest, least] = [i, away];
  }
  return nearest;
}

/** One `railcamNN.han`: the way of the eye and the way of the point that it looks at. */
class RailWay {
  #eye;
  #target;
  #duration;
  #keys; // the points of the target's keys, `[x, y, z, time]`
  #last = { place: [], pass: null }; // the answer for the last place, for one who stands still

  /** Whether the camera may take it. */
  active = true;

  constructor({ duration, tracks }) {
    const track = (name) => tracks.find(({ channel }) => channel === name);
    this.#eye = track('cameraPosition');
    this.#target = track('cameraTarget');
    this.#duration = duration;
    const { times, values } = this.#target;
    this.#keys = Array.from(times, (time, i) => [...values.subarray(i * 3, i * 3 + 3), time]);
  }

  /** The time at which the target comes nearest to a place. It halves in from the nearest key (0x2e3a48). */
  passes(place) {
    if (place.every((part, i) => part === this.#last.place[i])) return this.#last.pass;
    let points = this.#keys;
    let nearest = nearestOf(points, place);
    while (points.length > 1) {
      const from = points[Math.max(nearest - 1, 0)];
      const to = points[Math.min(nearest + 1, points.length - 1)];
      if (distance(from, to) < NEAR_ENOUGH) break;
      const step = (to[3] - from[3]) / PIECES;
      const between = Array.from({ length: PIECES - 1 }, (_, i) => this.#point(from[3] + step * (i + 1)));
      points = [from, ...between, to];
      nearest = nearestOf(points, place);
    }
    this.#last = { place: [...place], pass: { time: points[nearest][3], distance: distance(points[nearest], place) } };
    return this.#last.pass;
  }

  #point(time) {
    return [...sampleCurve(this.#target, time, this.#duration), time];
  }

  at(time) {
    return { eye: [...sampleCurve(this.#eye, time, this.#duration)], target: [...sampleCurve(this.#target, time, this.#duration)] };
  }
}

/** Looks from where the rails of the place say, on the one that passes nearest to the subject (0x2e37c0). */
export class Rail {
  #place;
  #ways;
  #zone = -1; // the only rail that counts, since the subject has been in its zone
  #current = -1;
  #change = null; // the way from one rail to another
  #last = null;

  /** The picture goes along with the subject in z. */
  zshift = false;

  /** `place` has `rails`, `railZone(point)` and `outOfCameraWall(eye, target)`. */
  constructor(place) {
    this.#place = place;
    this.#ways = place.rails.map((curves) => new RailWay(curves));
  }

  /** `n` counts from 1, and 0 is all of them (0x2f0610). */
  setActive(n, active) {
    this.#ways.forEach((way, i) => {
      if (n === 0 || n === i + 1) way.active = active;
    });
  }

  step(view, { subject }, dt) {
    if (!subject || subject.loading) return view;
    const place = subject.position;
    const time = this.#enterZone(place);
    const before = this.#current;
    const found = this.#choose(place);
    let next = view;
    if (found) {
      if (this.#current !== before && before >= 0 && time > 0) this.#change = { ...view, time, left: time };
      next = this.#blend(found, dt);
    }
    if (this.zshift) {
      const [x, y, z] = next.eye;
      next = { eye: [x, y, z + place[2] - next.target[2]], target: [next.target[0], next.target[1], place[2]] };
    }
    return { eye: this.#place.outOfCameraWall(next.eye, next.target), target: next.target };
  }

  /** Gives how long a change to another rail takes. Out of a zone, the last one goes on to count. */
  #enterZone(place) {
    if (this.#last?.every((part, i) => part === place[i])) return ZONE_TIME;
    this.#last = [...place];
    const zone = this.#place.railZone(place);
    if (!zone || !this.#ways[zone.rail - 1]?.active) return ZONE_TIME;
    this.#zone = zone.rail - 1;
    return Math.min(zone.time, MOST_ZONE_TIME);
  }

  #choose(place) {
    let best = null;
    this.#ways.forEach((way, i) => {
      if (!way.active || (this.#zone >= 0 && i !== this.#zone)) return;
      const pass = way.passes(place);
      if (best && !(pass.distance < best.distance)) return;
      best = pass;
      this.#current = i;
    });
    return best && this.#ways[this.#current].at(best.time);
  }

  #blend(rail, dt) {
    const change = this.#change;
    if (!change) return rail;
    change.left -= dt;
    const u = soft(Math.max(change.left, 0) / change.time);
    if (change.left <= 0) this.#change = null;
    return { eye: mix(rail.eye, change.eye, u), target: mix(rail.target, change.target, u) };
  }
}

// Behind the one who is played

const LOOK_AT = 0.7; // of the height
const DRAG = 0.1; // of the way that is left, in each step
const STEEP = 0.9;

const chestOf = ({ position: [x, y, z], height = 0 }) => [x, y + height * LOOK_AT, z];

/**
 * Dragged along behind the subject. With a locked target it goes to where the subject stands between
 * the two (0x2e2b80). `range()` gives `{ near, far, above }`, and `free(eye, target)` takes the eye out of walls.
 */
export class Chase {
  #range;
  #free;
  #first = true;

  constructor(range, free = (eye) => eye) {
    this.#range = range;
    this.#free = free;
  }

  step(view, { subject, lockTarget }) {
    if (!subject || subject.loading) return view;
    const { near, far, above } = this.#range();
    const chest = chestOf(subject);
    const middle = (near + far) / 2;
    if (this.#first) {
      this.#first = false;
      const yaw = yawOf(subject);
      return { eye: along(chest, [Math.sin(yaw), above / middle, Math.cos(yaw)], middle), target: chest };
    }
    let eye = [view.eye[0], chest[1] + above, view.eye[2]];
    if (lockTarget) eye = this.#lineUp(chest, subject.position[1], lockTarget, middle, above);
    const way = [eye[0] - chest[0], 0, eye[2] - chest[2]];
    const away = flat(way);
    const scale = (away < near ? near : Math.min(away, far)) / (away || 1);
    eye = [chest[0] + way[0] * scale, eye[1], chest[2] + way[2] * scale];
    if (lockTarget && isSteep(subject.position, lockTarget.position)) eye = view.eye;
    const target = mix(view.target, chest, DRAG);
    return { eye: this.#free(mix(view.eye, eye, DRAG), target), target };
  }

  /** Where the eye should be for a locked target. It also moves the point to look at up or down. */
  #lineUp(chest, feet, lockTarget, middle, above) {
    const way = minus(chest, chestOf(lockTarget));
    const length = Math.hypot(...way);
    const behind = along(chest, way, middle / (length || 1));
    chest[1] += (feet - behind[1]) * (length / (middle + length));
    return [behind[0], Math.max(behind[1] + above, feet), behind[2]];
  }
}

const isSteep = (a, b) => Math.abs(a[1] - b[1]) / Math.hypot(...minus(a, b)) > STEEP;

const HIGH = 200;

/** Whether one that flies is up in the air. Without a height to hover at, it is where it is (0x2fcef0). */
const isUp = ({ flyer, hoverHeight, position }) => Boolean(flyer) && (hoverHeight < 1e30 && hoverHeight !== null ? hoverHeight : position[1]) >= HIGH;

// In the LCL

const SWIM = { back: 150, up: 200, tilt: 100 };
const AHEAD = 400; // to the point it looks at
const SWING = Math.PI / 6;
const PARTNER = 4; // the first one it looks at, Kaworu

/**
 * Close behind the swimmer. With a target, on the line to it. Without one the eye stays and the view swings
 * a little against his turning (0x2e6a70). The place moves around him, but it needn't.
 */
export class Lcl {
  #fighters;
  #point = [0, 0, -AHEAD];
  #angle = 0;
  #aimless = true;
  #first = true;

  constructor(fighters = () => []) {
    this.#fighters = fighters;
  }

  /** Where the camera is put before the first step (0x2e68f0). */
  start({ position, turn }) {
    const eye = transform([0, 0, 0], compose(createMatrix(), position, turn), 0, SWIM.up, SWIM.back);
    return { eye, target: [...this.#point] };
  }

  step(view, { subject, lockTarget }) {
    if (!subject || subject.loading) return view;
    const { position } = subject;
    const partner = lockTarget ?? (this.#first ? this.#fighters().find(({ n }) => n === PARTNER) : null);
    this.#first = false;
    let { eye } = view;
    if (partner) {
      this.#point = [...partner.position];
      this.#aimless = false;
    } else {
      eye = this.#swing(view, position, yawOf(subject));
    }
    const target = mix(view.target, this.#pass(view.target, position), DRAG);
    return { eye: partner ? this.#behind(target, position) : eye, target };
  }

  #swing({ eye, target }, position, yaw) {
    if (!this.#aimless) {
      this.#point = [target[0], 0, target[2]];
      this.#angle = 0;
    }
    const ahead = angleOf(minus(this.#point, position)) - this.#angle;
    const way = [AHEAD * Math.sin(ahead), 0, AHEAD * Math.cos(ahead)];
    let from = eye;
    if (!this.#aimless) {
      const side = angleOf(minus(way, position));
      from = [position[0] - SWIM.back * Math.sin(side), SWIM.up, position[2] - SWIM.back * Math.cos(side)];
    }
    const turned = angleOf(minus(from, position)) - yaw;
    const most = 1 - Math.abs(Math.abs(turned / (Math.PI / 2)) - 1);
    this.#angle = (turned < 0 ? most : -most) * SWING;
    const [sin, cos] = [Math.sin(this.#angle), Math.cos(this.#angle)];
    this.#point = [way[2] * sin + way[0] * cos, 0, way[2] * cos - way[0] * sin];
    this.#aimless = true;
    return from;
  }

  /** Where the point to look at goes next: to the new one, but round the swimmer and not through him. */
  #pass(target, position) {
    const to = minus(this.#point, position);
    const from = angleOf(minus(target, position));
    const turn = angleOf(to) - from;
    if (Math.abs(turn) < Math.PI / 2) return this.#point;
    const half = from + wrap(turn) / 2;
    const away = (AHEAD + Math.hypot(...to)) / 2;
    return [
      position[0] + away * Math.sin(half),
      (this.#point[1] + target[1]) / 2 + position[1],
      position[2] + away * Math.cos(half),
    ];
  }

  #behind(target, position) {
    const way = minus(target, position);
    const side = angleOf(way);
    return [
      position[0] - SWIM.back * Math.sin(side),
      SWIM.up - SWIM.tilt * (way[1] / Math.hypot(...way)),
      position[2] - SWIM.back * Math.cos(side),
    ];
  }
}

// Bowling

const PIN = 303;
const CLOSE = 3; // times the distance to the ball

/** From in front of the one who aims, low above the ground (0x2e66c0). */
export class BowlingAim {
  #cmn;

  constructor(cmn) {
    this.#cmn = cmn;
  }

  step(view, { subject }) {
    if (!subject || subject.loading) return view;
    const [ahead, up] = [this.#cmn(0x200), this.#cmn(0x1fc)];
    const yaw = yawOf(subject);
    const way = [-Math.sin(yaw), 0, -Math.cos(yaw)];
    const eye = along([subject.position[0], up, subject.position[2]], way, ahead);
    return { eye, target: along(eye, way, ahead) };
  }
}

/** Behind the thing that was thrown, until it comes to the pins (0x2e61f0). `wallOn(from, way)` as in `Place`. */
export class BowlingBall {
  #cmn;
  #fighters;
  #wallOn;
  #way = null;

  constructor({ cmn, fighters = () => [], wallOn = () => null }) {
    this.#cmn = cmn;
    this.#fighters = fighters;
    this.#wallOn = wallOn;
  }

  step(view, { subject }) {
    if (!subject || subject.loading) return view;
    const [back, up, ahead, low] = [0x84, 0x88, 0x8c, 0x90].map((at) => this.#cmn(at));
    const pin = this.#fighters().find((one) => one !== subject && one.n === PIN);
    if (pin && flat(minus(view.eye, pin.position)) < CLOSE * back) return view;
    this.#way ??= this.#wayOf(subject);
    const [x, y, z] = subject.position;
    const [dx, , dz] = this.#way;
    const eye = [x - back * dx, y + up, z - back * dz];
    const target = [x + ahead * dx, low, z + ahead * dz];
    return { eye: this.#beforeWall(eye, target, subject.position), target };
  }

  #wayOf({ velocity }) {
    const speed = Math.hypot(...velocity) || 1;
    return velocity.map((part) => part / speed);
  }

  /** If a wall comes between the eye and the line of sight above the ball, it goes 1 behind that side of the wall that is nearer. */
  #beforeWall(eye, target, place) {
    const far = flat(minus(eye, target));
    if (far === 0) return eye; // straight above a ball that has no direction
    const rise = flat(minus(place, target)) / far;
    const above = [place[0], target[1] + (eye[1] - target[1]) * rise, place[2]];
    const way = minus(eye, above);
    const length = Math.hypot(...way);
    const back = way.map((part) => part / length);
    const wall = this.#wallOn(above, back);
    return wall && wall.near < length ? along(above, back, wall.near + 1) : eye;
  }
}

// The camera of a fight

/** The scene in the middle of fight 13 (0x32d010): it stands level, looks along +z, and then goes back and up. */
const DUEL = { eye: [214, 10, -818], ahead: [0, 0, 1], back: 2.4, up: 1.15 };

const isGone = (character) => Boolean(character?.gone);

/**
 * `arena` has `place`, `fighters` and `cmn(at)`. The page draws it like any other camera.
 * Commands for a place without rails give false and change nothing.
 */
export class FightCamera extends Camera {
  #arena;
  #rail = null;

  /** Who is followed. A character that disappears is let go, and the camera stands still. */
  subject = null;
  /** What the player has locked on to. His mind writes it in every step (0x3393d0). */
  lockTarget = null;

  constructor(arena) {
    super();
    this.#arena = arena;
    arena.place?.layRails?.();
  }

  get #rails() {
    const { place } = this.#arena;
    if (!this.#rail && place?.rails?.length && !place.loading) this.#rail = new Rail(place);
    return this.#rail;
  }

  /** `<camrail>`. Without a body it stays with the one it has. */
  rail(body, { frames = BLEND, zshift = false } = {}) {
    const rail = this.#rails;
    if (!rail) return false;
    this.subject = body ?? this.subject;
    rail.zshift = zshift;
    this.steer(rail, frames);
    return true;
  }

  /** `<camrail_inactive>`: `n` counts from 1, and 0 is all of them. */
  setRail(n, active) {
    this.#rails?.setActive(n, active);
    return this.#rails !== null;
  }

  /** `<camchr>`. The last fight has it farther away while somebody flies (0x2e32c0). */
  follow(body, { frames = BLEND, final = false } = {}) {
    const { cmn } = this.#arena;
    const rangeAt = (at) => ({ near: cmn(at), far: cmn(at + 4), above: cmn(at + 8) });
    const range = () => rangeAt(final && this.#arena.fighters.some(isUp) ? 0x1c8 : 0x1bc);
    this.subject = body ?? this.subject;
    this.steer(new Chase(range, (eye, target) => this.#arena.place?.outOfCameraWall(eye, target) ?? eye), frames);
  }

  /** `<cammode LCL>`, for the one it follows already. */
  lcl() {
    if (!this.subject) return false;
    const goal = new Lcl(() => this.#arena.fighters);
    this.stand(goal.start(this.subject));
    this.steer(goal);
    return true;
  }

  /** While the player aims with the hammer. */
  aim({ frames = BLEND } = {}) {
    this.steer(new BowlingAim(this.#arena.cmn), frames);
  }

  /** After the throw, once the thing has left the hands. */
  ball(thing, { frames = BLEND } = {}) {
    this.subject = thing;
    this.steer(new BowlingBall({
      cmn: this.#arena.cmn, fighters: () => this.#arena.fighters, wallOn: (from, way) => this.#arena.place?.wallOn(from, way) ?? null,
    }), frames);
  }

  /** The scene in fight 13 begins. It ends with `rail(player, { frames: 0 })`. */
  duel() {
    this.subject = null;
    this.hold(DUEL.eye, DUEL.ahead);
  }

  /** One step back and up in that scene (0x32d6c0). */
  duelBack() {
    const { ahead, back, up } = DUEL;
    this.shift([-back * ahead[0], up, -back * ahead[2]]);
  }

  update(dt, steady) {
    if (isGone(this.subject)) this.subject = null;
    if (isGone(this.lockTarget)) this.lockTarget = null;
    super.update(dt, steady);
  }
}

// The controller

const SHAKING = [1, 3]; // results of a blow: it hits, or it is guarded

/** How the motors run when the player is struck, for `pad.rumble`, or null. `hit` is what `strike` gives (0x339f00). */
export function rumbleOf({ result, raw }, cmn) {
  if (!SHAKING.includes(result) || !(raw > 0)) return null;
  const at = raw < cmn(0x180) ? 0x188 : raw < cmn(0x184) ? 0x194 : 0x1a0;
  return { large: cmn(at), small: cmn(at + 4), frames: cmn(at + 8) };
}
