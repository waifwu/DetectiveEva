// What decides for a fighter (the base class 0x300000, vtable 0x483b60). A mind only asks its owner for something,
// the body says whether it may. Addresses are the original's, SLPM_665.74.

import { GAIT } from '../states.mjs';
import { turnAlong, turned } from '../turns.mjs';

/** 1 for a high, 0 for a normal and 2 for a weak jump: where cmnparam has the push of each, in N s. */
const PUSH = { 0: 0x14c, 1: 0x150, 2: 0x148 };

export class Mind {
  owner;
  /** Whether it stands differently when it has few points left. */
  changesStance = true;
  #hasStance = [false, false, false];

  constructor(owner) {
    this.owner = owner;
  }

  get arena() { return this.owner.world; }

  // What its owner tells it

  /** The owner is there with all its clips, and this mind is its own (0x300100). */
  start() {
    this.#hasStance = [1, 2, 3].map((slot) => this.owner.hasClip(slot));
  }

  /** Another one takes its place. */
  stop() {}

  /** Once a step, after the idle request and before the body turns to what was asked for (0x300170). */
  think() {
    if (this.changesStance) this.owner.setStance(this.#stance());
  }

  /** `hit`: `{ attacker, victim, result, blow, real, raw }`. */
  onHitGiven() {}

  onHitTaken() {}

  /** It wrestles with somebody from now on. */
  onWrestle() {}

  /** That one is gone for good. */
  onRemoved() {}

  #stance() {
    const { hp, hpMax } = this.owner;
    const { cmn } = this.arena;
    const left = hp / hpMax;
    if (left < cmn(0x114) && this.#hasStance[2]) return 2;
    return left < cmn(0x110) && this.#hasStance[1] ? 1 : 0;
  }

  // What all of them can do. Directions as in `Acting`: 0 forward, 1 left, 2 right, 3 back

  /** 0x3004c0. */
  walk(direction) { return this.#go(direction, this.isWeak ? GAIT.weakWalk : GAIT.walk); }

  /** 0x300560. */
  run(direction) { return this.#go(direction, this.isWeak ? GAIT.weakRun : GAIT.run); }

  get isWeak() { return this.owner.speedSync() < this.arena.cmn(0x48); }

  #go(direction, gait) {
    const { owner } = this;
    return owner.held ? owner.holdWalk(direction, gait) : owner.walk(direction, gait);
  }

  /** 0x300440. */
  step(direction) {
    return this.owner.step(direction, this.owner.speedSync() >= this.arena.cmn(0x44));
  }

  /** 0x300600. */
  guard() {
    const { owner } = this;
    return owner.held ? owner.holdGuard() : owner.guard();
  }

  /** 0x3003b0. */
  airAttack() {
    return this.owner.attack(this.owner.speedSync() >= this.arena.cmn(0x40) ? 1 : 0);
  }

  /** The button came in time: the clip runs on into the next blow. */
  goOnWithChain() {
    this.owner.chainWait = -1;
    this.owner.chainWindow = -1;
  }

  /** Jumps off along `way`, with `part` of its full strength (0x300240). */
  leap(way, part = 1) {
    const { owner } = this;
    const { cmn } = this.arena;
    const sync = owner.speedSync();
    let kind = 2;
    if (sync >= cmn(0x4c)) kind = sync < cmn(0x50) ? 0 : 1;
    if (!(owner.held ? owner.holdJump(kind) : owner.jump(kind))) return false;
    owner.push = turned(turnAlong(way), [0, 0, cmn(PUSH[kind]) * part]);
    return true;
  }

  /** Goes on turning to look along `-back`, with its own speed. */
  turnFrom(back) {
    this.owner.turnToward(0, turnAlong(back), true);
  }
}
