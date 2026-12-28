// Eva 01 in the bowling, fights 10, 21 and 11 (0x310030): she can take aim with the hammer, and throws it in another
// way than other things. Addresses are the original's, SLPM_665.74.

import { STATE } from '../states.mjs';
import { effectFiles } from './effect-files.mjs';
import { Eva01 } from './eva01.mjs';

const HAMMER = 302;
const ARROW = 410; // on the ground, where she aims
const CLIP = { getsReady: 67, aims: 68, throws: 69, thinksBetter: 70 };
const SHOUTS = { voice: 126, line: 131, count: 5, kind: 3 };

export class Eva01InBowling extends Eva01 {
  #files = effectFiles(this.world.assets, ARROW); // so that they are here in time

  constructor(world, options) {
    super(world, { ...options, words: new Set([...options.words ?? [], 'bowling']) });
  }

  get loading() { return super.loading || this.#files.some(({ ready }) => !ready); }

  /** 0x310420. */
  get hasHammer() { return this.held?.n === HAMMER; }

  /** Whatever else is asked for (0x3101b0). */
  getReady() {
    const { hold } = STATE;
    Object.assign(this, { nextState: hold, nextSlot: CLIP.getsReady, thenState: hold, thenSlot: CLIP.aims });
  }

  /** 0x310260. */
  aim() {
    return this.slot !== CLIP.getsReady && this.request(STATE.hold, CLIP.aims, { loops: true });
  }

  /** She puts the hammer down after all (0x3103a0). */
  stopAiming() { return this.canRequest(STATE.hold) && (this.request(STATE.hold, CLIP.thinksBetter) || this.forceIdle()); }

  /** 0x3102d0. */
  bowl() {
    if (!this.request(STATE.ride, CLIP.throws)) return false;
    const n = this.world.dice.below(SHOUTS.count);
    this.world.fight?.say({ voice: SHOUTS.voice + n, line: SHOUTS.line + n, kind: SHOUTS.kind });
    return true;
  }
}
