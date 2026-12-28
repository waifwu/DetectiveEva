// The base of 117 and 121, the minds of the two Otsugouki, 106 and 107 (vtable 0x4873b0): they notice walls near
// their target and near themselves. Addresses are the original's, SLPM_665.74.

import { STATE } from '../states.mjs';
import { ComputerMind } from './computer.mjs';

const unit = (way) => {
  const length = Math.hypot(...way) || 1;
  return way.map((part) => part / length);
};

export class OtsuMind extends ComputerMind {
  getsUp = true;
  /** It has got up, and nothing has come of it yet. */
  gotUp = false;

  /** 0x334910. */
  think(dt) {
    super.think(dt);
    if (this.owner.state === STATE.getUp) this.gotUp = true;
  }

  /** The way to the target, 1 long. */
  get ahead() { return unit(this.target.position.map((part, i) => part - this.owner.position[i])); }

  /** Whether a wall is less than `length` behind the target. Never if that one is more than `most` away (0x334950). */
  wallBehindTarget(length, most) {
    const distance = this.distanceTo(this.target);
    if (distance > most) return false;
    const [x, , z] = this.ahead;
    return this.arena.place.wallAhead(this.target.position, unit([x, 0, z]), Math.min(length, distance));
  }

  /** Whether less than `length` is free in a direction, seen towards the target. Ahead that one is in the way (0x334a50). */
  isBlocked(direction, length) {
    if (direction === 0) return this.distanceTo(this.target) < length;
    const [x, y, z] = this.ahead;
    const way = [null, [z, y, -x], [-z, y, x], [-x, -y, -z]][direction];
    return this.arena.place.wallAhead(this.owner.position, way, length);
  }
}
