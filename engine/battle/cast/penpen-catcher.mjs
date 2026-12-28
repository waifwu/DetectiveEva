// Shinji in the music room, 1 with the word `penpen` (fight 14, 0x31bb60): he goes slowly and bent, and holds things in
// his own way. Addresses are the original's, SLPM_665.74.

import { Fighter } from '../fighter.mjs';
import { GAIT, STATE } from '../states.mjs';

/** The clip of each slot, where it differs (0x31bd70). */
const CLIPS = { 1: 501, 100: 502, 102: 503, 80: 504, 82: 505, 81: 506, 90: 507, 91: 508, 92: 509, 93: 510 };
const LEAP = 100; // slot
const HOLDS = 102; // slot, plus the stance

export class PenpenCatcher extends Fighter {
  #gait = GAIT.walk;

  fileOf(slot) { return CLIPS[slot] ?? slot; }

  /** 0x31bcb0. */
  walk(direction, gait) {
    const isGranted = super.walk(direction, gait);
    if (isGranted) this.#gait = gait;
    return isGranted;
  }

  /** What Penpen hears from afar (0x31bcf0). */
  get isRunning() {
    return this.state === STATE.walk && (this.#gait === GAIT.run || this.#gait === GAIT.weakRun);
  }

  /** 0x31bd30. */
  get isLeaping() { return this.state === STATE.grab && this.slot === LEAP; }

  /** From now on he only stands there with him, whatever he was doing (0x31bc80). */
  catchPenpen() {
    Object.assign(this, { nextState: STATE.hold, nextSlot: HOLDS + this.stance, thenState: 0, thenSlot: 0 });
    this.mindOff = true;
  }
}
