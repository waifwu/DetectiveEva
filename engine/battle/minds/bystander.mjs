// Mind 119, of the Evas of Asuka and Rei in the fights against the Otsugouki: they walk about, keep out of its way
// and now and then dodge its blows (0x336690). Addresses are the original's, SLPM_665.74.

import { STATE } from '../states.mjs';
import { HelperMind } from './helper.mjs';

const IN_FRONT = 1.0471976; // of the target, 60 degrees to both sides
const AWAY = 500; // cm
const WAYS = [0, 2, 1, 3]; // of a step, by the random number

export class BystanderMind extends HelperMind {
  getsUp = true;

  /** 0x3366e0. */
  start() {
    super.start();
    this.target = null;
    this.findTarget();
  }

  /** The first one that lives and is no friend, however far away (0x336730). */
  findTarget() {
    if (this.target) return true;
    const { owner, arena } = this;
    this.target = this.others((one) => one !== arena.player && !one.death && !owner.isFriend(one))[0] ?? null;
    return this.target !== null;
  }

  /** 0x336950. */
  toIdle() { this.setState('roam'); }

  /** 0x336800. */
  enterNear() { this.stand(); }

  /** 0x336830. */
  updateNear(dt) {
    const distance = this.findTarget() ? this.distanceTo(this.target) : Infinity;
    if (distance > this.nearDistance) this.toIdle();
    else if (this.stage === 1) {
      if (!this.#dodge(distance)) this.stage = 0;
    } else if (this.#dodge(distance)) this.stage = 1;
    else if (this.timer > 0) {
      this.timer -= dt;
      if (this.timer <= 0) this.clear();
    } else this.#goAway();
  }

  /** Guards or steps aside while the target strikes and could reach it (0x336970). */
  #dodge(distance) {
    const { target, owner, arena } = this;
    if (target.state !== STATE.attack) return false;
    const { near, far } = target.motionRecord();
    if (!(near < distance && distance < near + far && Math.abs(this.angleFromTarget) < IN_FRONT)) return false;
    if (arena.draw() & 1) return owner.guard();
    return owner.step(WAYS[arena.draw() & 3], false);
  }

  /** 0x336ba0. */
  #goAway() {
    const { owner, target, arena } = this;
    if (!owner.isFree) return;
    this.faceTarget();
    arena.dice.next(); // for nothing
    const way = [0, 2].map((i) => owner.position[i] - target.position[i]);
    const part = AWAY / (Math.hypot(...way) || 1);
    const [x, y, z] = owner.position;
    this.addPoint([x + way[0] * part, y, z + way[1] * part], { radius: 200, run: true });
    this.acted();
  }
}
