// The player's mind number 9, for fight 14: Shinji doesn't strike. If he goes, the button to grab makes him leap at
// Penpen, else he reaches for what is there (0x33cf60). Addresses are the original's, SLPM_665.74.

import { HOLD, STATE } from '../states.mjs';
import { PlayerMind } from './player.mjs';

const VOICE = { leap: 119, holds: 120 };
const TO_SAY = 2; // only a voice
const DUST = { particle: 4, steps: 60 };

export class PenpenCatcherMind extends PlayerMind {
  /** What came of reaching for something: null, or 'reaches' and then 'waits'. */
  #hopes = null;

  start() {
    super.start();
    this.arena.assets.particles(DUST.particle);
  }

  #say(voice) {
    const { fight } = this.arena;
    if (!fight?.speaking()) fight?.say({ voice, kind: TO_SAY });
  }

  /** 0x33d030. */
  think(dt) {
    super.think(dt);
    const { held, state } = this.owner;
    if (this.#hopes === 'reaches') {
      if (state === STATE.grab) this.#hopes = 'waits';
    } else if (this.#hopes === 'waits') {
      if (held) this.#say(VOICE.holds);
      if (held || state === STATE.idle) this.#hopes = null;
    }
  }

  punch() {}

  kick() {}

  cower() {}

  /** 0x33d130. */
  grab() {
    const { owner } = this;
    if (owner.state === STATE.walk) {
      owner.grab(HOLD.wrestling);
      owner.emit(DUST.particle, owner.position, DUST.steps);
      this.#say(VOICE.leap);
      return;
    }
    this.#hopes = 'reaches';
    owner.grab(HOLD.lifted);
  }
}
