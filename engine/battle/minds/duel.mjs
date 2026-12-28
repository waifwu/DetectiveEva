// Number 101, and the base of 111 and 114: it keeps out of the way of blows and strikes back at one who guards
// (0x31fc70). Addresses are the original's, SLPM_665.74.

import { AIR_STATE } from '../body.mjs';
import { STATE } from '../states.mjs';
import { ComputerMind } from './computer.mjs';

const RADIAN = Math.PI / 180;
const PUNCH = 0;
const KICK = 1;
const JUMP_PAUSE = 10; // steps
const RARELY = 0.1;
const JUMPS_FROM = { near: 500, far: 1000 }; // cm
const REACH_OF_HANDS = 120; // cm, of one who grabs
const SEEN = { dodge: 80 * RADIAN, guard: 50 * RADIAN }; // how far the target may look past it
const WAYS = [1, 1, 2, 3]; // to dodge: left, left, right, back
const BACK = 3;

const HELPLESS = [STATE.dying, STATE.getUp, STATE.down];
const guards = ({ state }) => state === STATE.guard || state === STATE.holdGuard;

export class DuelMind extends ComputerMind {
  getsUp = true;
  #phase = 'search';
  #technique = PUNCH; // the last blow
  #jumpPause = 0;
  #isDecided = false; // how it dodges
  #steps = false; // it steps aside, and doesn't run
  #direction = 0;

  constructor(owner) {
    super(owner);
    this.states.duel = { update: () => this.updateDuel() };
  }

  /** 0x31ffe0. */
  start() {
    super.start();
    this.setState('duel');
  }

  /** 0x320b00. */
  updateDuel() {
    if (HELPLESS.includes(this.owner.state)) return;
    if (this.target) this.faceTarget();
    if (!this.target || this.target.death) this.#phase = 'search';
    const distance = this.target ? this.distanceTo(this.target) : 0;
    switch (this.#phase) {
      case 'search':
        this.target = this.nearestEnemy();
        if (this.target) this.#phase = 'choose';
        break;
      case 'choose': this.#choose(distance); break;
      case 'dodge': if (!this.dodge(distance)) this.#phase = 'choose'; break;
      default: if (!this.guardBlow(distance)) this.#phase = 'choose';
    }
  }

  #choose(distance) {
    this.#isDecided = false;
    if (this.arena.dice.below(3) === 2) {
      if (this.guardBlow(distance)) {
        this.#phase = 'guard';
        return;
      }
    } else if (this.dodge(distance)) {
      this.#phase = 'dodge';
      return;
    }
    if (!this.attackTarget(distance)) this.approach(distance);
  }

  /** It strikes only at one who guards, and else dodges. False if the target is too near or too far (0x320080). */
  attackTarget(distance) {
    const { owner, arena, target } = this;
    const sync = owner.damageSync();
    const isInChain = owner.chainWindow > 0;
    let technique = PUNCH;
    if (!isInChain) {
      technique = this.chance(0.5) ? KICK : PUNCH;
      this.#technique = technique;
    }
    const { near, far } = this.motionOf(this.#technique);
    if (distance > near + far || distance < near) return false;
    if (this.#jumpPause > 0) {
      this.#jumpPause -= 1;
      return true;
    }
    if (!guards(target)) {
      this.dodge(distance);
      return true;
    }
    if (this.chance(RARELY) && sync > arena.cmn(0x40) && !isInChain) {
      if (this.#leapAt(distance)) this.#jumpPause = JUMP_PAUSE;
      else owner.attack(technique);
    } else if (owner.air === AIR_STATE.falling) this.airAttack();
    else if (isInChain) this.goOnWithChain();
    else owner.attack(technique);
    return true;
  }

  /** The farther away the target is, the steeper. */
  #leapAt(distance) {
    const [from, to] = [this.owner.position, this.target.position];
    return this.leap([to[0] - from[0], distance, to[2] - from[2]]);
  }

  /** Steps or runs out of the reach of what the target does (0x320650). */
  dodge(distance) {
    const { owner, target } = this;
    if (owner.chainWindow > 0 || guards(owner) || Math.abs(this.angleFromTarget) > SEEN.dodge) return false;
    const { near, far } = this.#threat();
    if (!this.#isDecided) {
      this.#isDecided = true;
      this.#direction = WAYS[this.arena.dice.below(WAYS.length)];
      this.#steps = target.state === STATE.grab || owner.damageSync() < this.arena.cmn(0x48) || this.#direction === BACK;
    }
    if (distance >= near + far || distance <= near) return false;
    return this.#steps ? this.step(this.#direction) : this.run(this.#direction);
  }

  #threat() {
    const { target } = this;
    if (target.player?.running) {
      if (target.state === STATE.attack) return target.motionRecord();
      if (target.state === STATE.grab) return { near: 0, far: REACH_OF_HANDS };
    }
    return { near: 0, far: 0 };
  }

  /** 0x320440. */
  guardBlow(distance) {
    const { owner, target } = this;
    if (owner.chainWindow > 0 || this.#isDecided || target.state !== STATE.attack) return false;
    const { near, far } = target.motionRecord();
    return distance < near + far && distance > near && Math.abs(this.angleFromTarget) < SEEN.guard && owner.guard();
  }

  /** 0x320980. */
  approach(distance) {
    if (this.owner.air === AIR_STATE.falling) return;
    if (distance > JUMPS_FROM.near && distance < JUMPS_FROM.far && this.chance(RARELY)) this.#leapAt(distance);
    else this.run(0);
  }
}
