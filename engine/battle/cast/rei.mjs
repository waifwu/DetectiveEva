// Rei in fight 1, 2, with the arms of the schoolgirl in her. She loses her points by herself, and dies of it after
// two minutes and three quarters. Addresses are the original's, SLPM_665.74.

import { cut } from '../clock.mjs';
import { Fighter } from '../fighter.mjs';
import { Neck } from '../neck.mjs';
import { STATE } from '../states.mjs';
import { turned } from '../turns.mjs';

const FREE = 3; // her stance without an arm in her
const ARM_OUT = 63; // and the number of the arm: a clip
const SILENT = 2; // the first two come without a clip
const VOICE = { dies: 38, cries: 37 };
const CRIES = [30, 60, 120, 150]; // seconds
const TO_SAY = 2; // only a voice
const BLOWS = 3; // techniques. From here on they are what they are
const RADIAN = Math.PI / 180;
const FACE = [0, 120, 0]; // of the player, from his feet

export class Rei extends Fighter {
  #silent = SILENT;
  #seconds = 0;
  #cries = 0;
  #neck = null;
  #seen = null; // the player, if she looks at him

  /** Who has her arms in her. */
  girl = null;
  /** `1 << n` for each arm, 1 or 2. */
  feelers = 0;

  /** 0x30c470. */
  setUp() {
    super.setUp();
    this.#neck = new Neck(this);
    this.world.dice.below(2); // how often she changes her stance in silence, but the two ways do the same
  }

  animate(dt) {
    this.#neck?.release();
    super.animate(dt);
  }

  /** 0x30c4d0. */
  update(dt) {
    this.#seen = this.#sees(this.world.player) ? this.world.player : null;
    super.update(dt);
    if (this.death) return;
    this.changeHp(-this.world.cmn(0xd4));
    if (this.hp < 1) {
      this.die();
      this.#say(VOICE.dies);
      return;
    }
    this.#seconds = cut(this.#seconds + cut(dt / 60));
    if (!(this.#seconds > CRIES[this.#cries])) return;
    this.#say(VOICE.cries);
    this.#cries += 1;
  }

  /** Only while she stands still, and he is near and in front of her. */
  #sees(player) {
    if (this.state !== STATE.idle || !player) return false;
    const [x, y, z, w] = this.turn;
    const [left, , ahead] = turned([-x, -y, -z, w], this.position.map((part, i) => part - player.position[i]));
    return Math.hypot(left, ahead) <= this.world.cmn(0xe8) && Math.abs(Math.atan2(left, ahead)) <= this.world.cmn(0xec) * RADIAN;
  }

  turnNeck() {
    const { position, turn } = this.#seen ?? {};
    this.#neck?.update(position ? turned(turn, FACE).map((part, i) => part + position[i]) : null);
  }

  #say(voice) { this.world.fight?.say({ voice, kind: TO_SAY }); }

  /** Her stance says which arm is in her, the last one if there are two (0x30c8e0). */
  attach(n) {
    this.setStance(n);
    this.feelers |= 1 << n;
    if (this.#silent > 0) this.#silent -= 1;
    else this.hurtPart(n);
  }

  /** 0x30c970. */
  detach(n) {
    this.feelers &= ~(1 << n);
    if (this.stance === n) this.setStance(this.#nextStance());
    if (this.hasClip(ARM_OUT + n) && this.hurtPart(n)) this.nextSlot = ARM_OUT + n;
  }

  /** That of one of the arms that are left, by chance (0x30ca20). */
  #nextStance() {
    if (!this.feelers) return FREE;
    const order = [0, 1, 2];
    for (let i = 1; i < order.length; i += 1) {
      const other = this.world.dice.below(i + 1);
      [order[i], order[other]] = [order[other], order[i]];
    }
    return order.find((n) => this.feelers & (1 << n));
  }

  /** She struggles, each time in the way that fits (0x30c7f0). */
  attack(n) {
    if (n >= BLOWS) return super.attack(n);
    return this.stance !== FREE && super.attack(this.stance);
  }

  /** Only friends can hit her (0x30c870). */
  ignoresHit(attacker, attack, mask) {
    return !this.isFriend(attacker) || super.ignoresHit(attacker, attack, mask);
  }

  die() {
    super.die();
    this.girl?.withdraw();
  }
}
