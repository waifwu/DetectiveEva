// Doctor Katsuragi, 218, the enemy of fight 16 (0x312e20). For one of his blows he makes an effect that strikes for him.
// If something stops him before it is ready, it fades. Addresses are the original's, SLPM_665.74.

import { Fighter } from '../fighter.mjs';
import { effectFiles } from './effect-files.mjs';

const GROWS = 440;
const FADES = 2; // a clip of it
const EFFECTS = [{ n: GROWS, clips: [1, FADES] }, { n: 441, clips: [1] }];

export class Katsuragi extends Fighter {
  #effect = null;
  #isGrowing = false;
  #files; // of the effects, so that they are here in time

  constructor(world, options) {
    super(world, options);
    this.#files = EFFECTS.flatMap(({ n, clips }) => effectFiles(world.assets, n, clips));
  }

  /** 0x312f90. */
  get loading() { return super.loading || this.#files.some(({ ready }) => !ready); }

  /** 0x312f40. */
  update(dt) {
    super.update(dt);
    if (!this.#effect?.gone) return;
    this.#effect = null;
    this.#isGrowing = false;
  }

  /** 0x312ff0. */
  onEvent(event) {
    if (event.type === 'value') this.#isGrowing = event.value === 1;
    super.onEvent(event);
    if (event.type === 'prop' && this.prop?.n === GROWS) this.#effect = this.prop;
  }

  /** 0x3130a0. */
  leaveState(old, next) {
    super.leaveState(old, next);
    if (!this.#isGrowing) return;
    this.#isGrowing = false;
    this.#effect?.dropClips();
    this.#effect?.enqueue({ slot: FADES, speed: 1, blend: 0, loops: 0 });
  }
}
