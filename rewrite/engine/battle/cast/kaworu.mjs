// Kaworu in the LCL, 4, the enemy of fight 15 (vtable 0x485550). Each blow that costs him a point makes him say more, and
// he does not fall before he has said it all. Addresses are the original's, SLPM_665.74.

import { RESULT } from '../combat.mjs';
import { Fighter } from '../fighter.mjs';
import { effectFiles } from './effect-files.mjs';

const TALK = 62; // the voice of the first of his eleven parts
const SAID_AFTER = [2, 4, 6, 8, 11]; // how many of them, by blows
const TO_SAY = 2; // only a voice
const COMES_BACK = 442; // the effect that his mind makes

export class Kaworu extends Fighter {
  #blows = 0;
  #said = 0;
  #toSay = 0;
  #rests = false; // for one step after each part
  #files; // of the effect, so that they are here in time

  constructor(world, options) {
    super(world, options);
    this.#files = effectFiles(world.assets, COMES_BACK);
  }

  get loading() { return super.loading || this.#files.some(({ ready }) => !ready); }

  /** Something is still to be said or to be heard (0x313290). */
  get isTalking() { return this.#said !== this.#toSay || Boolean(this.world.fight?.speaking()); }

  /** 0x3132d0. */
  update(dt) {
    super.update(dt);
    if (this.#said >= this.#toSay) return;
    if (this.#rests) this.#rests = false;
    else if (this.world.fight?.say({ voice: TALK + this.#said, kind: TO_SAY })) {
      this.#said += 1;
      this.#rests = true;
    }
  }

  /** With one point left no blow counts as long as he talks (0x3131b0). */
  takeHit(attacker, mask) {
    if (this.hp < 2 && this.isTalking) return RESULT.noPoints;
    const result = super.takeHit(attacker, mask);
    if (result !== RESULT.hit) return result;
    this.#toSay = SAID_AFTER[this.#blows] ?? this.#toSay;
    this.#blows += 1;
    return result;
  }

  /** Comes out of nothing under him, and goes when it is over. */
  appear() {
    const [x, y, z] = this.position;
    const effect = this.world.makeEffect(COMES_BACK);
    effect.enqueue({ slot: 1 });
    effect.move({ x, y: y - 100, z });
    return effect;
  }
}
