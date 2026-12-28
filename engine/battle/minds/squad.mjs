// Evas 02 and 00 in fight 13, number 115 (0x32e3d0, vtable 0x486ec0): they run after the ball or after Eva 01 and kick
// at it, and get in the way. While her foot is over the ball they are far away. Addresses are the original's,
// SLPM_665.74.

import { STATE } from '../states.mjs';
import { HelperMind } from './helper.mjs';

const BACILLUS = 217;
const AWAY = [-100001, 0, 0.6]; // 0x479748
const LOW = 100; // cm. What is higher up they can't kick
const TECHNIQUE = 3;
const LARGE = 3; // a size
const BESIDE_HER = 200; // cm

export class SquadMind extends HelperMind {
  period = 120;
  nearDistance = 200;
  getsUp = true;
  #before = null; // where it stood when the scene began

  constructor(owner) {
    super(owner);
    this.states.away = { enter: () => this.stand(), update: () => this.#comeBack(), exit: () => { this.#before = null; } };
  }

  /** 0x32e730. */
  think(dt) {
    const { owner, target } = this;
    if (target && !target.death) {
      if (target.mind?.isUnderFoot) {
        if (this.#before) return;
        this.#before = [...owner.position];
        owner.setPosition(AWAY);
        this.setState('away');
        return;
      }
      if (this.#before) {
        owner.setPosition(this.#before);
        this.#before = null;
      }
    }
    super.think(dt);
  }

  /** 0x32e890. */
  #comeBack() {
    if (this.target?.isLoose) this.setState('roam');
  }

  /** 0x32eb40. */
  enterNear() { this.stand(); }

  /** 0x32e810. */
  updateNear() {
    if (this.target.position[1] < LOW) this.owner.attack(TECHNIQUE);
    else this.faceTarget();
    this.setState('roam');
  }

  get runsUpTo() { return 400; }

  get walksUpTo() { return 400; }

  /** 3 runs to Eva 01 and 4 walks there (0x32e990). */
  otherAction(n) {
    if (n !== 3 && n !== 4) return;
    this.eva ??= this.others(({ n: number }) => number === 101)[0] ?? null;
    this.stopFacing();
    if (this.eva) this.addFollow(this.eva, { radius: BESIDE_HER, run: n === 3 });
  }

  /** 0x32e8f0. */
  onHitTaken(hit) {
    if (hit.attacker.n === BACILLUS) this.owner.hurt(LARGE);
    super.onHitTaken(hit);
  }
}
