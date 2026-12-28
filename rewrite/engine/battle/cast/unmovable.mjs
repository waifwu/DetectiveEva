// An Eva that nothing can push, with the word `weightmax` (0x311a90): 103 in fights 12 and 13, tied to 336.
// Addresses are the original's, SLPM_665.74.

import { Fighter } from '../fighter.mjs';

const BOUND_TO = 336;

export class Unmovable extends Fighter {
  /** 0x311bb0. */
  setUp() {
    super.setUp();
    const { body } = this;
    this.rec.weight = -1;
    body.mass = 1;
    body.pull(true);
    body.fixed = true;
    Object.assign(this.collides, { map: false, move: false });
  }

  /** 0x311c60. */
  touchesCharacter(other) { return other.n === BOUND_TO; }

  touchesWall() { return true; }
}
