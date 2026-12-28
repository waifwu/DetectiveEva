// The camera of a place: cuts, moves, curves, following and shaking.

import { createTrack, sampleCurve } from '../formats/curves.mjs';
import { degreesOf } from './matrix.mjs';
import { Shake } from './spring.mjs';

const RADIAN = Math.PI / 180;
const MOVE = 60; // updates, if a script gives none
const START = { eye: [0, 300, -600], target: [0, 0, 0], fov: 45 }; // 0x2e1af0

const SHAKE = { x: 0, y: 1, z: 0, power: 25, elasticity: 0.1, attenuation: 0.1 };

const FOLLOW = { near: 400, far: 600, above: 200 }; // 0x2e2b20
const FOLLOW_END = { near: 400, far: 650, above: 200 }; // 0x2e2110
const LOOK_AT = 0.7; // of the character's height
const KEEP = 0.9; // of the place before

const WIDTH = 640; // the picture that windows count in
const HEIGHT = 480;

/** Of three numbers given by name, those that are given. */
const fill = (given, present) => ['x', 'y', 'z'].map((axis, i) => given?.[axis] ?? present[i]);

/** A line through keys `{ time, x, y, z }`, or a point that stays if there are none. */
class Path {
  #track = null;
  #end = 0;
  #out;

  constructor(keys, present) {
    this.#out = [...present];
    if (!keys?.length) return;
    this.#track = createTrack(
      Float32Array.from(keys, ({ time }) => time),
      Float32Array.from(keys.flatMap(({ x, y, z }) => [x, y, z])),
      3,
    );
    this.#end = keys.at(-1).time;
  }

  get end() {
    return this.#end;
  }

  at(time) {
    return this.#track ? sampleCurve(this.#track, time, this.#end, this.#out) : this.#out;
  }
}

/** Goals of a movement. `update(dt)` gives true when the camera can rest there. Those of the fights are in battle/cameras.mjs. */
class Point {
  constructor(eye, target) {
    this.eye = eye;
    this.target = target;
  }

  update() {
    return true;
  }
}

/** `<camanm>`: runs through its keys from time 1 on (0x2e4a90). */
class Curves {
  #paths;
  #time = 1;
  #end;
  #started = false;

  constructor(eye, target) {
    this.#paths = [eye, target];
    this.#end = Math.max(eye.end, target.end);
  }

  get eye() {
    return this.#paths[0].at(this.#time);
  }

  get target() {
    return this.#paths[1].at(this.#time);
  }

  update(dt) {
    if (this.#started) this.#time += dt;
    this.#started = true;
    return this.#time >= this.#end;
  }
}

/** `<camchr>`: 500 behind the character, then dragged along (0x2e2b80). */
class Chase {
  #body;
  #range;

  constructor(body, range) {
    this.#body = body;
    this.#range = range;
    const { x, y, z } = this.#place();
    const yaw = degreesOf(body.turn).y * RADIAN;
    const away = (range.near + range.far) / 2;
    this.eye = [x + away * Math.sin(yaw), y + range.above, z + away * Math.cos(yaw)];
    this.target = [x, y, z];
  }

  #place() {
    const [x, y, z] = this.#body.position;
    return { x, y: y + this.#body.height * LOOK_AT, z };
  }

  update() {
    const { x, y, z } = this.#place();
    const { near, far, above } = this.#range;
    const [dx, dz] = [this.eye[0] - x, this.eye[2] - z];
    const away = Math.hypot(dx, dz) || 1;
    const scale = Math.min(Math.max(away, near), far) / away;
    const drag = (from, to) => from.map((part, i) => part * KEEP + to[i] * (1 - KEEP));
    this.target = drag(this.target, [x, y, z]);
    this.eye = drag(this.eye, [x + dx * scale, y + above, z + dz * scale]);
    return false;
  }
}

/**
 * `eye` and `target` are what to draw with, shaking and all. `fov` is the number in the script, not
 * the angle: `vertical = 2 * atan(0.75 * atan(fov * pi / 180))` (0x29ab10).
 */
export class Camera {
  #eye = [...START.eye];
  #target = [...START.target];
  #goal = null;
  #blend = null;
  #shake = new Shake();
  #shaken = [0, 0, 0]; // how far shaking has moved it
  #link = null;
  #free = null; // the way it looks while it has no target

  eye = [...START.eye];
  target = [...START.target];
  roll = 0;
  fov = START.fov;
  near = 1;
  far = 30000;

  /** Still on its way. After a move it takes one more update to come to rest (0x2e1d20). */
  get busy() {
    return this.#goal !== null;
  }

  moveTo({ eye, target, frames = MOVE }) {
    const goal = new Point(fill(eye, this.#eye), fill(target, this.#target));
    if (frames < 1) {
      this.#eye = [...goal.eye];
      this.#target = [...goal.target];
    }
    this.#go(goal, frames);
  }

  moveAlong({ eye, target, frames = MOVE }) {
    this.#go(new Curves(new Path(eye, this.#eye), new Path(target, this.#target)), frames);
  }

  /** `body` is a character: `position`, `turn` and `height`. */
  follow(body, { frames = MOVE, final = false } = {}) {
    this.#go(new Chase(body, final ? FOLLOW_END : FOLLOW), frames);
  }

  /**
   * For goals that say where to go from where the camera stands: `step({ eye, target }, camera, dt)` gives the
   * next eye and target. They never rest, and go on in a blend, which works on what they give (0x2e5970).
   */
  steer(goal, frames = 0) {
    this.#go(goal, frames);
  }

  /** Puts it somewhere at once. What it does goes on from there. */
  stand({ eye, target }) {
    this.#eye = [...eye];
    this.#target = [...target];
  }

  /** Stands still and looks along `ahead`, whatever its target was, until it gets a goal again. */
  hold(eye, ahead) {
    this.#goal = null;
    this.#blend = null;
    this.#eye = [...eye];
    this.#free = [...ahead];
  }

  /** Moves the eye alone. */
  shift(way) {
    this.#eye = this.#eye.map((part, i) => part + way[i]);
  }

  #go(goal, frames) {
    this.#free = null;
    this.#goal = goal;
    this.#blend = frames < 1 ? null : { left: frames, frames, eye: [...this.#eye], target: [...this.#target] };
  }

  /**
   * From now on the camera keeps its way to a point: `find()` gives the point, or null if it is
   * gone. `relative` says that eye and target already are that way (0x2ea470, 0x2ea770).
   */
  link(find, relative) {
    const point = find && !relative ? find() : [0, 0, 0];
    this.#link = find && point ? {
      find,
      eye: this.#eye.map((part, i) => part - point[i]),
      target: this.#target.map((part, i) => part - point[i]),
    } : null;
  }

  shake(options) {
    const given = Object.entries(options).filter(([, value]) => value !== undefined);
    this.#shake.push({ ...SHAKE, ...Object.fromEntries(given) });
  }

  stopShaking() {
    this.#shake.stop();
  }

  /** After the characters have moved and before the ground is searched (order 5200). */
  followLink() {
    const point = this.#link?.find();
    if (!point) return;
    this.#eye = this.#link.eye.map((part, i) => part + point[i]);
    this.#target = this.#link.target.map((part, i) => part + point[i]);
  }

  /**
   * The direction is worked out before the camera moves, so in a move it is one step behind (order 7000).
   * Shaking moves the camera itself, each step by what the offset has changed (0x2e1de8). So a cut in the
   * middle of it, which puts the camera somewhere, leaves it a little beside. `steady` leaves out the shaking.
   */
  update(dt, steady = false) {
    const way = this.#free ?? this.#target.map((part, i) => part - this.#eye[i]);
    this.#step(dt);
    this.#shake.update(dt);
    for (let i = 0; i < 3; i += 1) {
      const offset = steady ? 0 : this.#shake.offset[i];
      this.#eye[i] += offset - this.#shaken[i];
      this.#target[i] += offset - this.#shaken[i];
      this.#shaken[i] = offset;
      this.eye[i] = this.#eye[i];
      this.target[i] = this.eye[i] + way[i];
    }
  }

  #step(dt) {
    const goal = this.#goal;
    const blend = this.#blend;
    if (!goal) return;
    if (goal.step) {
      this.stand(goal.step({ eye: this.#eye, target: this.#target }, this, dt));
    } else {
      const over = !blend && goal.update(dt);
      this.stand(goal);
      if (over) this.#goal = null;
    }
    if (!blend) return;
    blend.left -= dt;
    const r = Math.max(blend.left, 0) / blend.frames;
    const u = r * r * (3 - 2 * r);
    const back = (to, from) => to.map((part, i) => part + (from[i] - part) * u);
    this.#eye = back(this.#eye, blend.eye);
    this.#target = back(this.#target, blend.target);
    if (blend.left <= 0) this.#blend = null;
  }

  /**
   * Where it stands now and the point that it looks at. `eye` and `target` are for drawing, and their direction is
   * one step older. A player's stick counts from this one (0x3393d0).
   */
  get view() {
    return { eye: [...this.#eye], target: [...this.#target] };
  }

  // For what lies over the picture

  /** The angle about y that it looks along, in radians. 0 is along +z. */
  get yaw() {
    return Math.atan2(this.target[0] - this.eye[0], this.target[2] - this.eye[2]);
  }

  /** Its own directions as the picture shows them, each with the length 1. */
  get axes() {
    const way = this.target.map((part, i) => part - this.eye[i]);
    const length = Math.hypot(...way) || 1;
    const [x, y, z] = way.map((part) => part / length);
    const { yaw, roll } = this;
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    const level = Math.hypot(x, z);
    const [side, over] = [[-cos, 0, sin], [-sin * y, level, -cos * y]];
    return {
      right: side.map((part, i) => part * Math.cos(roll) - over[i] * Math.sin(roll)),
      up: over.map((part, i) => part * Math.cos(roll) + side[i] * Math.sin(roll)),
      ahead: [x, y, z],
    };
  }

  /**
   * Where a point is in the picture of 640 x 480: `{ x, y, depth }`, x to the right and y down (0x27d490).
   * With a `depth` of 0 or less it is behind the camera.
   */
  project(point) {
    const way = point.map((part, i) => part - this.eye[i]);
    const { right, up, ahead } = this.axes;
    const along = (axis) => axis.reduce((sum, part, i) => sum + part * way[i], 0);
    const depth = along(ahead);
    const wide = Math.atan(this.fov * RADIAN); // half of the picture, one unit away (0x11c3c0)
    return {
      x: WIDTH / 2 + ((WIDTH / 2) * along(right)) / (depth * wide),
      y: HEIGHT / 2 - ((WIDTH / 2) * along(up)) / (depth * wide),
      depth,
    };
  }
}
