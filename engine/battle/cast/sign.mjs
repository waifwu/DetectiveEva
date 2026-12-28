// Signs, trees and poles, 311 to 313 and 315: they stand on one foot and fall over when they are hit, thrown or let go
// of (0x31bfc0). Addresses are the original's, SLPM_665.74.

import { AIR_STATE } from '../body.mjs';
import { FightObject, normalOf } from '../object.mjs';
import { degreesOf, mixTurns, turnFromDegrees } from '../../matrix.mjs';

const SHARE = 0.2; // of a push
const LIES = 90; // degrees about x
const FALLS = 0.05; // of the way in a step
const BOUNCE = 0.7;

export class Sign extends FightObject {
  #fall = null; // `{ from, to, part }`

  /** 0x31c020. */
  update(dt) {
    super.update(dt);
    if (!this.#fall) return;
    const { from, to } = this.#fall;
    const part = Math.min(this.#fall.part + FALLS, 1);
    this.setTurn(mixTurns([0, 0, 0, 1], from, to, part));
    this.#fall.part = part;
    if (part === 1) this.#fall = null;
  }

  /** 0x31c170. */
  shove(impulse) {
    super.shove(impulse.map((part) => part * SHARE));
    this.setAir(AIR_STATE.falling);
    const { y, z } = degreesOf(this.turn);
    this.#fall = { from: [...this.turn], to: turnFromDegrees([0, 0, 0, 1], LIES, y, z), part: 0 };
  }

  /** From now on it bumps into everything, whatever it did before, and doesn't stay upright (0x31c0e0). */
  letGo() {
    super.letGo();
    Object.assign(this.collides, { map: true, move: true, height: true });
    if (!this.flies) this.shove([0, 0, 0]);
  }

  /** 0x31c240. */
  touchesCharacter(other, touch) {
    this.world.touching = touch;
    this.hitOther(other);
    this.#bounce(touch);
    return false;
  }

  /** 0x31c270. */
  touchesWall(touch) {
    this.#bounce(touch);
    return super.touchesWall(touch);
  }

  /** 0x31c2a0. */
  #bounce(touch) {
    const normal = normalOf(touch[1], this.position);
    const { velocity } = this;
    const along = velocity.reduce((sum, part, i) => sum + part * normal[i], 0);
    if (along >= 0) return;
    for (let i = 0; i < 3; i += 1) velocity[i] = (velocity[i] - 2 * along * normal[i]) * this.rec.bounce * BOUNCE;
  }
}
