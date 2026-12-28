// Whom the player has locked on to (0x305400). He faces that one, the camera keeps both in the picture, and window
// 055 draws its rings there. Addresses are the original's, SLPM_665.74.

import { STATE } from '../states.mjs';
import { wrap } from '../turns.mjs';

const RADIAN = Math.PI / 180;
const FIGHTER = 4; // the types from here up
const HELPLESS = [STATE.dying, STATE.down, STATE.getUp];
/** The widest cone, in degrees to each side, and by how much each next one is narrower. */
const AHEAD = { spread: 45, step: 15 };

const farFrom = (a) => ({ position: b }) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export class Lock {
  #self;

  /** A fighter or a thing, or null. */
  target = null;
  /** Only then is anybody looked for. It is so from the press of the button on, also if nobody was there. */
  active = false;

  constructor(self) {
    this.#self = self;
  }

  /** The button goes down: whoever stands where he looks (0x305430). */
  begin() {
    if (this.target || HELPLESS.includes(this.#self.state)) return;
    this.active = true;
    this.search(wrap(this.#self.yaw - Math.PI), AHEAD);
  }

  release() {
    this.target = null;
    this.active = false;
  }

  /**
   * Takes the one in that direction, seen from the target that there is, else from himself. The narrowest cone that
   * still holds somebody counts, and in it the nearest. If there is nobody, all stays as it was (0x305540).
   */
  search(yaw, { spread, step }) {
    if (!this.active) return;
    const { position } = this.target ?? this.#self;
    const beside = ({ position: [x, , z] }) => Math.abs(wrap(Math.atan2(x - position[0], z - position[2]) - yaw));
    let found = this.#choices();
    let narrowest = [];
    for (let most = spread; most > 0; most -= step) {
      found = found.filter((one) => beside(one) < most * RADIAN);
      if (!found.length) break;
      narrowest = found;
    }
    if (!narrowest.length) return;
    const distance = farFrom(position);
    this.target = narrowest.reduce((best, one) => (distance(one) < distance(best) ? one : best));
  }

  /** Everybody who isn't dead, away or on his side, and all things. */
  #choices() {
    const { world, held } = this.#self;
    const isOnHisSide = (one) => one.type >= FIGHTER && this.#self.isFriend(one);
    return [...world.fighters, ...world.objects].filter((one) => (
      one !== this.#self && one !== held && one !== this.target && !one.death && !one.away && !isOnHisSide(one)
    ));
  }

  /** Loses the target once it is dead, away or in his own hands, but not once the fight is decided (0x305900). */
  check() {
    const { target } = this;
    if (!target || this.#self.world.fight?.result) return;
    if (target.death || target.away || target.holder === this.#self) this.release();
  }
}
