// Number 102, Rei in fight 1: she turns away from the schoolgirl and struggles, three times at the beginning and
// then twice a minute (0x322700). Addresses are the original's, SLPM_665.74.

import { turnAlong } from '../turns.mjs';
import { ComputerMind } from './computer.mjs';

const FIRST = 3;
const PAUSE = 1800; // steps, and up to as many again
const TOO_NEAR = 200; // cm
const PAIN = 36; // a voice
const TO_SAY = 2; // only a voice

export class ReiMind extends ComputerMind {
  changesStance = false;
  #first = FIRST;
  #pause = 0;

  /** 0x322a60. */
  start() {
    super.start();
    this.#rest();
  }

  #rest() { this.#pause = PAUSE + this.arena.dice.below(PAUSE); }

  /** 0x322750. */
  think(dt) {
    super.think(dt);
    const { owner } = this;
    if (owner.girl) this.#mind(owner.girl);
    if (!owner.feelers) return;
    if (this.#first > 0 && owner.attack(0)) this.#first -= 1;
    this.#pause -= dt;
    if (this.#pause <= 0 && owner.attack(0)) this.#rest();
  }

  /** She looks at her at once, and struggles if she comes too near. */
  #mind(girl) {
    const { owner } = this;
    owner.setTurn(turnAlong([owner.position[0] - girl.position[0], 0, owner.position[2] - girl.position[2]]));
    if (this.distanceTo(girl) < TOO_NEAR) this.#pause = 0;
  }

  /** 0x3229c0. */
  onHitTaken({ attacker }) {
    if (attacker === this.owner || this.owner.isFriend(attacker)) this.#pause = 0;
    this.arena.fight?.say({ voice: PAIN, kind: TO_SAY });
  }
}
