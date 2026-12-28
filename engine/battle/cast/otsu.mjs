// The first Otsugouki of fight 19, 106. When it has few points left the mask comes off its face, 337, and can be lifted
// and thrown like any thing. Addresses are the original's, SLPM_665.74.

import { turned } from '../turns.mjs';
import { Fighter } from '../fighter.mjs';

const MASK = 337;
const HOLDER = 100; // the node where it sits
const PUSH = 200; // N s, backwards
const BELOW = 11; // cm under that node, where the push meets it
const WALKS_THROUGH = 50; // steps

export class Otsu extends Fighter {
  #mask = this.world.create({ n: MASK, set: 1 });
  #isOff = false;
  #through = 0;

  get loading() { return super.loading || this.#mask.loading; }

  catchUp() {
    this.#mask.catchUp();
    super.catchUp();
  }

  /** 0x311db0. */
  takeHit(attacker, mask) {
    const result = super.takeHit(attacker, mask);
    if (!this.#isOff && this.hp / this.hpMax <= this.world.cmn(0x1b8)) this.#loseIt();
    return result;
  }

  /** 0x311e90. */
  #loseIt() {
    const mask = this.#mask;
    if (mask.gone) return;
    const [x, y, z] = this.nodePosition([0, 0, 0], HOLDER) ?? this.position;
    this.world.characters.push(mask);
    mask.setPosition([x, y, z]);
    mask.standsOnPersons = false;
    mask.shove(turned(this.turn, [0, 0, PUSH]), [x, y - BELOW, z]);
    this.show({ tag: HOLDER, on: false });
    this.#isOff = true;
    this.#through = WALKS_THROUGH;
  }

  /** It lies at its feet at first (0x311e40). */
  touchesCharacter(other) {
    if (other !== this.#mask || this.#through < 0) return super.touchesCharacter(other);
    this.#through -= this.world.speed;
    return true;
  }
}
