// Shinji himself, 1, whom the player has in fight 1 (0x31ab90). He cries out when he strikes and when he is hit.
// Addresses are the original's, SLPM_665.74.

import { Fighter } from '../fighter.mjs';

const TO_SAY = 2; // only a voice
const STRIKES = { first: 116, count: 3 };
const HURT = { first: 34, count: 3 }; // each once, one after the other
const HURT_AGAIN = { first: 114, count: 2 };

export class Shinji extends Fighter {
  #cries = 0;

  #say(voice) { return this.world.fight?.say({ voice, kind: TO_SAY }) ?? false; }

  #sayOne({ first, count }) { this.#say(first + (this.world.draw() % count)); }

  /** 0x31ac10. */
  attack(n) {
    if (!super.attack(n)) return false;
    this.#sayOne(STRIKES);
    return true;
  }

  /** Whatever came of the blow (0x31ace0). */
  takeHit(attacker, mask) {
    const result = super.takeHit(attacker, mask);
    if (this.#cries >= HURT.count) this.#sayOne(HURT_AGAIN);
    else if (this.#say(HURT.first + this.#cries)) this.#cries += 1;
    return result;
  }
}
