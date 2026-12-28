// The player's mind number 10, for fight 12: whoever has caught Eva 02 can strike the sword in its hand (0x33bbd0).
// Addresses are the original's, SLPM_665.74.

import { PlayerMind } from './player.mjs';

const STRIKES = 1; // `rideAction`
const THROWS = 2;
const HINT = { after: 600, line: 56 };

export class SwordMind extends PlayerMind {
  #time = 0;
  #isTold = false;

  /** 0x33bcd0. */
  think(dt) {
    super.think(dt);
    this.#time += dt;
    if (this.#time <= HINT.after || this.#isTold) return;
    this.#isTold = true;
    this.arena.fight?.say({ line: HINT.line, kind: 4 });
  }

  /** 0x33bd60. */
  wrestleSquare() { this.owner.rideAttack(STRIKES, 1); }

  /** 0x33bd70. */
  wrestleCross() { this.owner.rideAttack(STRIKES, 2); }

  /** 0x33bd80. */
  wrestleTriangle() { this.owner.rideAttack(THROWS, 0); }
}
