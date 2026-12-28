// Eva 01 in fight 13, with the word `bacillus` (vtable 0x4847c0). The ball knocks her down and sits on her until she
// has shaken it off, and then she can stamp on it. Addresses are the original's, SLPM_665.74.

import { STATE } from '../states.mjs';
import { Eva01 } from './eva01.mjs';

const EVA = 5; // the type
const SLOT = { fallen: 43, lies: 47, getsUp: 48, waits: 90, shakes: 91, liftsFoot: 102, aims: 103, stamps: 104 };

/** What she tells the ball (+0x2e0): nothing, it has her, she will hit it, she was too late or wrong, she stamps. */
export const ANSWER = { none: 0, caught: 1, right: 2, wrong: 3, stamps: 4 };

export class Eva01WithBacillus extends Eva01 {
  answer = ANSWER.none;
  /** The ball sits on her (+0x2e4). */
  isSatOn = false;

  /** `state` null: whatever she is doing. */
  #go(state, clip, slot, thenState, thenSlot) {
    if ((state !== null && !this.canRequest(state)) || !this.hasClip(slot)) return false;
    Object.assign(this, { nextState: clip, nextSlot: slot, thenState, thenSlot });
    return true;
  }

  /** It has leapt at her (0x30fb20). */
  fall() {
    if (!this.#go(STATE.down, STATE.down, SLOT.fallen, STATE.down, SLOT.lies)) return false;
    this.answer = ANSWER.caught;
    return true;
  }

  /** With the ball on her (0x30fb90). */
  getUpWithIt() { return this.#go(STATE.getUp, STATE.getUp, SLOT.getsUp, STATE.idle, SLOT.shakes); }

  /** Both sticks move, or they rest (0x30fc30, 0x30fc70). */
  shake(moves) { return this.#go(null, STATE.idle, moves ? SLOT.shakes : SLOT.waits, 0, 0); }

  /** 0x30fc00. */
  shakeOff() {
    this.forceIdle();
    this.answer = ANSWER.none;
  }

  /** 0x30fcb0. */
  liftFoot() { return this.#go(STATE.hurt, STATE.attack, SLOT.liftsFoot, STATE.idle, SLOT.aims); }

  /** 0x30fd20. */
  stamp() {
    if (!this.#go(STATE.attack, STATE.attack, SLOT.stamps, STATE.idle, this.idleSlot)) return false;
    this.answer = ANSWER.none;
    return true;
  }

  /** The ball sucks at her (0x30fed0). */
  suffer() {
    this.changeHp(-this.world.cmn(0x238));
    if (this.hp < 1) this.die();
  }

  /** 0x30fe30. */
  onHitGiven(hit) {
    super.onHitGiven(hit);
    if (hit.victim.type === EVA) return;
    this.answer = ANSWER.none;
    if (hit.victim.hp >= 1) {
      this.forceIdle();
      return;
    }
    Object.assign(this, { nextState: STATE.idle, nextSlot: SLOT.stamps, thenState: 0, thenSlot: 0 });
    this.mind.isOff = true;
  }
}
