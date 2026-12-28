// A player for the tests of fight 2: he reads the texts, does what each lesson asks for, and then beats the angel, or
// only runs after it.

import { STATE } from '../engine/battle/states.mjs';
import { stickAlong } from './fight-player.mjs';
import { Striker } from './striker.mjs';

const ANGEL = 6; // the type. Its number changes
const TAP = 20; // steps between two presses
const LOOK = 40; // steps between two looks whether he gets on
const STUCK = 60; // cm in that time
const NEAR = 160; // cm from the angel, no building is in the way there
const BESIDE = 100;
const AT_REST = [STATE.idle, STATE.walk];

/** What there is to do in lesson 1 and 2: the buttons, and the state in which she then is. */
const TASKS = {
  1: [[{ triangle: 1 }, STATE.jump], [{ l2: 1 }, STATE.grab]],
  2: [[{ square: 1 }, STATE.attack], [{ cross: 1 }, STATE.attack], [{ circle: 1, lx: 1 }, STATE.step]],
};

/** `next()` gives what `Pad.set` takes. */
export class TutorialPlayer {
  #arena;
  #strikes;
  #button;
  #striker = null;
  #steps = 0;
  #lesson = -1;
  #done = 0; // tasks of this lesson
  #isAsked = false; // the button of the next one is pressed
  #last = [0, 0]; // where he was at the last look
  #side = 0; // around a building: 1 or -1
  #turn = 1;

  /** `strikes`: whether he does so with his `button` after the lessons. */
  constructor(arena, { strikes = true, button = 'square' } = {}) {
    this.#arena = arena;
    this.#strikes = strikes;
    this.#button = button;
  }

  get #angel() { return this.#arena.fighters.find(({ type }) => type === ANGEL); }

  get #way() {
    const [from, to] = [this.#arena.player.position, this.#angel.position];
    return [to[0] - from[0], to[2] - from[2]];
  }

  next() {
    const { fight, player } = this.#arena;
    this.#steps += 1;
    const taps = this.#steps % TAP < 2;
    if (fight.frozen) return taps ? { circle: 1 } : {};
    const lesson = fight.tutorial?.lesson ?? -1;
    if (lesson !== this.#lesson) [this.#lesson, this.#done] = [lesson, 0];
    if (lesson < 0 || !player) return {};
    if (lesson === 0) return stickAlong(this.#arena, this.#way);
    return lesson < 3 ? this.#practises(taps) : this.#fights();
  }

  #practises(taps) {
    const { player } = this.#arena;
    const [pad, state] = TASKS[this.#lesson][this.#done] ?? [];
    if (!pad) return {};
    if (this.#isAsked && player.state === state) {
      this.#done += 1;
      this.#isAsked = false;
    } else if (taps && AT_REST.includes(player.state)) {
      this.#isAsked = true;
      return pad;
    }
    return {};
  }

  #fights() {
    const [x, z] = this.#way;
    const distance = Math.hypot(x, z);
    if (this.#steps % LOOK === 0) this.#lookAround(distance);
    if (this.#side) return stickAlong(this.#arena, [-z * this.#side + x * 0.3, x * this.#side + z * 0.3]);
    if (!this.#strikes) return distance > BESIDE ? stickAlong(this.#arena, [x, z]) : {};
    this.#striker ??= new Striker(this.#arena, this.#angel, { button: this.#button });
    return this.#striker.next();
  }

  /** When a building is in the way he goes along it for a while, the next time to the other side. */
  #lookAround(distance) {
    const [x, , z] = this.#arena.player.position;
    const gotOn = Math.hypot(x - this.#last[0], z - this.#last[1]);
    this.#last = [x, z];
    if (distance < 2 * NEAR || (this.#side === 0 && gotOn > STUCK)) this.#side = 0;
    else if (this.#side === 0 || gotOn < STUCK) this.#side = (this.#turn *= -1);
    else if (this.#steps % (3 * LOOK) === 0) this.#side = 0;
  }
}
