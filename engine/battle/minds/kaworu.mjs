// Number 109, Kaworu in the LCL of fight 15: he drifts to and fro, strikes whoever comes near, slips aside when the
// other strikes, and comes back out of nothing if they lose each other (0x330aa0). Addresses are the original's,
// SLPM_665.74.

import { STATE } from '../states.mjs';
import { turnAlong, turned } from '../turns.mjs';
import { ComputerMind } from './computer.mjs';

const SHINJI = 5;
const STRIKE = 0; // his only technique
const SIDE = { left: 1, right: 2 };
const BACK = 3;
const LOST = 800; // cm between them
const FARTHEST = 1e6;
const OUT_OF_SIGHT = 300; // one far above the other, as the camera sees it
const TURN = 60; // steps until he does something else
const FIRST_TURN = 30; // near the other
const LONGEST_CHASE = 240;
const DOES = { strikes: 0, stepsBack: 1, drawsBack: 2 }; // near the other: the first two. Far: 0 and 1 go on, 3 nothing

const minus = (a, b) => a.map((part, i) => part - b[i]);

export class KaworuMind extends ComputerMind {
  #action = null;
  #timer = 0;
  #isFresh = true; // the first step of a state
  #seesBlow = false;
  #effect = null;

  constructor(owner) {
    super(owner);
    const states = { roam: this.#roam, near: this.#near, dodge: this.#dodge, chase: this.#chase, vanish: this.#vanish };
    for (const [name, update] of Object.entries(states)) {
      this.states[name] = { enter: () => this.#begin(), update: (dt) => update.call(this, dt) };
    }
  }

  /** 0x330f80. */
  start() {
    super.start();
    this.target = this.others(({ n }) => n === SHINJI)[0] ?? null;
    this.setState('roam');
  }

  /** 0x331e20. */
  toIdle() { this.setState('roam'); }

  /** 0x331020. */
  #begin() {
    this.clear();
    this.#action = null;
    this.#timer = 0;
    this.#isFresh = true;
    this.stage = 0;
  }

  /** Where his one blow reaches (0x2fb510). */
  get #reach() { return this.motionOf(STRIKE); }

  get #way() { return minus(this.owner.position, this.target.position); }

  /** Turns up and down too, but not while he strikes (0x331c70). */
  #face() {
    const { owner } = this;
    if (owner.state !== STATE.attack) owner.turnToward(0, turnAlong(this.#way));
  }

  /** The end of a stretch of time. It is so in the first step too. */
  #isOver(dt) {
    this.#timer -= dt;
    return this.#timer < 0;
  }

  /** The other strikes at him, and he saw it in time. While the blow lasts he looks at it in every second step. */
  #watch() {
    const { target } = this;
    this.#seesBlow = target.state === STATE.attack && !this.#seesBlow;
    if (!this.#seesBlow) return;
    const { near, far, angle } = target.motionRecord();
    const distance = this.distanceTo(target);
    if (near < distance && distance < far && Math.abs(this.angleFromTarget) < angle / 2 && this.arena.dice.below(2) === 0) {
      this.setState('dodge');
    }
  }

  /** Before the other falls he says what he has to say. */
  get #spares() { return this.target.hp < 2 && this.owner.isTalking; }

  // His states

  /** 0x331060. */
  #roam(dt) {
    const { owner, target } = this;
    if (!target) return;
    const away = Math.hypot(...this.#way);
    if (this.#reach.near < away && away < this.#reach.far) this.setState('near');
    const isAbove = Math.abs(owner.position[1]) > owner.height && this.distanceTo(target) < OUT_OF_SIGHT;
    if (away > LOST || isAbove) {
      this.setState('vanish');
      return;
    }
    this.#watch();
    this.#face();
    if (this.#isOver(dt)) {
      this.#action = this.arena.dice.below(4);
      this.#timer = TURN;
      this.clear();
      this.#isFresh = false;
    }
    if (this.#action === 0 || this.#action === 1) this.run(0);
    else if (this.#action === DOES.drawsBack) this.walk(BACK);
  }

  /** 0x3313a0. */
  #near(dt) {
    const { owner, target } = this;
    if (!target) return;
    if (this.distanceTo(target) > this.#reach.far) this.setState('roam');
    if (this.#isOver(dt)) {
      this.#action = this.#isFresh ? null : this.arena.dice.below(2);
      this.#timer = this.#isFresh ? FIRST_TURN : TURN;
      this.#isFresh = false;
    }
    this.#watch();
    if (this.#action === DOES.strikes && this.#spares) this.#action = DOES.stepsBack;
    this.#face();
    if (this.#action === DOES.stepsBack) this.step(BACK);
    else if (this.#action === DOES.strikes) owner.attack(STRIKE);
  }

  /** 0x331660. */
  #dodge() {
    if (!this.target) return;
    const side = this.arena.dice.below(2) === 1 ? SIDE.left : SIDE.right;
    this.#face();
    this.step(side);
    this.setState('chase');
  }

  /** After a step aside he goes for the other at once (0x331730). */
  #chase(dt) {
    const { owner, target } = this;
    if (!target) return;
    if (this.#spares) this.setState('near');
    this.#face();
    if (this.distanceTo(target) < this.#reach.far) {
      owner.attack(STRIKE);
      this.setState('near');
    } else this.followTarget({ radius: this.#reach.far, run: true });
    if (this.#isFresh) this.#timer = LONGEST_CHASE;
    this.#isFresh = false;
    if (this.#isOver(dt)) this.setState('roam');
  }

  /** Gone, and there again beside the other, who is always in the middle of the place (0x331900). */
  #vanish() {
    const { owner } = this;
    this.#face();
    this.#drawAway();
    if (this.stage === 0) {
      let angle = this.arena.dice.next() * 2 ** -32 * Math.PI;
      if (this.arena.dice.below(2) === 1) angle = -angle;
      owner.want = [this.#reach.far * Math.sin(angle), 0, this.#reach.far * Math.cos(angle)];
    } else if (this.stage === 1) this.#effect = owner.appear();
    else if (this.stage === 2) {
      if (this.#effect.busy) return;
    } else {
      this.#effect.gone = true;
      this.#effect = null;
      this.toIdle();
      return;
    }
    this.stage += 1;
  }

  /**
   * As far as they are too far from each other he goes, along his back. The original doesn't stop him, and he doubles the
   * way in each step, to the end of its numbers. Nobody sees him then, and he comes back from anywhere.
   */
  #drawAway() {
    const { owner } = this;
    const tooFar = Math.hypot(...this.#way) - LOST;
    if (tooFar > 0 && tooFar < FARTHEST) owner.setPosition(turned(owner.turn, [0, 0, tooFar]).map((part, i) => part + owner.position[i]));
  }
}
