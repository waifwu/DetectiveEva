// The player's mind number 3, for fight 3: Eva 01 against a piano. Standing on it she doesn't jump but stamps on it
// (vtable 0x4875e0). Addresses are the original's, SLPM_665.74.

import { PlayerMind } from './player.mjs';

const PIANOS = [202, 206]; // all stages but the last, though only 203, 205 and 206 carry anybody
const FIRM = 0.3; // a lighter press jumps even there
const STAMP = 9; // the technique

const isPiano = (thing) => thing?.n >= PIANOS[0] && thing.n <= PIANOS[1];

export class PianistMind extends PlayerMind {
  /** 0x33af20. */
  jump(pressure) {
    if (pressure > FIRM && isPiano(this.owner.standsOn)) this.owner.attack(STAMP);
    else super.jump(pressure);
  }
}
