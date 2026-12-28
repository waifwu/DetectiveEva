// The player's mind number 4, for fight 4: the right stick is the bow of the cello, and his hands have no time for
// anything else (vtable 0x487650). The notes are for the music game (`music-game.mjs`). Addresses are the original's,
// SLPM_665.74.

import { PlayerMind } from './player.mjs';

const CALLS = [1, 3, 1].map((speaker, i) => ({ voice: 51 + i, line: 156 + i, kind: 3, speaker })); // Misato and Rei

export class CellistMind extends PlayerMind {
  #hits = 0;

  /** 0x33b090. */
  think(dt) {
    this.owner.bow = (1 - this.pad.rightStick[0]) / 2;
    super.think(dt);
  }

  /** The first three times somebody is worried. Whether it can be said or not, it counts (0x33b160). */
  onHitTaken(hit) {
    super.onHitTaken(hit);
    if (this.#hits < CALLS.length) this.arena.fight?.say(CALLS[this.#hits]);
    this.#hits += 1;
  }

  punch() {}

  kick() {}

  grab() {}
}
