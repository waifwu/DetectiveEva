// Eva 02 in the hands of the angel, which is the sword it holds (fight 12, 0x3110c0). Whenever it has lost enough
// points it staggers, and then it can be caught and the sword struck. A few strokes set it free, but without points
// left it is broken.
// Addresses are the original's, SLPM_665.74.

import { EFFECT_SET, filesOf } from '../../figure.mjs';
import { cut } from '../clock.mjs';
import { RESULT } from '../combat.mjs';
import { Fighter } from '../fighter.mjs';
import { STATE } from '../states.mjs';

const EVA01 = 101;
const CLIP = { staggers: 47, stands: 4, struck: { 201: 48, 202: 49 } }; // `struck` by the technique of the one who holds it
const STAGGERING = 3; // a stance
const RIDES = 2; // it is thrown down, and that costs real points
const MARK = { byDamage: 432, staggers: 434, inHold: 435 };
const MARKS = [430, MARK.byDamage, MARK.staggers, MARK.inHold];
const HEAL = { after: 300, every: 60 }; // steps without a blow
const GOES_ON = Math.fround(0.4); // the part of the longest time that it leaves between two blows
const SAY = { struck: 54, opened: 55, cry: 57 };
/** Events of the clip in which it falls: it loses its sword. Not if it is broken. */
const ENDS = new Set(['hide', 'prop', 'propPosition', 'propRotation', 'propClip']);

export class Eva02 extends Fighter {
  /** It staggers, and can be caught. */
  isOpen = false;
  /** Strokes while it is held that it still takes. After them it is free. */
  openHits = 0;
  #lost = 0; // points since it staggered last
  #staggers = false; // with this blow, or the next if this one was guarded
  #struckInHold = false;
  #wasGuarded = false; // its last blow
  #goesOn = false; // with the next blow of its combination
  #quiet = 0; // steps since it lost points
  #heals = false;

  /** 0x311200. */
  setUp() {
    super.setUp();
    this.openHits = this.world.cmn(0x174);
    for (const n of MARKS) filesOf(this.world.assets, n, EFFECT_SET, 2);
  }

  /** 0x3118b0. */
  update(dt) {
    if (!this.isOpen) this.#heal(dt);
    super.update(dt);
  }

  #heal(dt) {
    this.#quiet += dt;
    if (this.#quiet > HEAL.after && !this.#heals) this.#heals = true;
    else if (this.#heals && this.#quiet > HEAL.after + HEAL.every) {
      this.#lost = Math.max(this.#lost - 1, 0);
      this.changeHp(1);
      this.#quiet = HEAL.after;
    }
  }

  // Being hit

  /** 0x3112b0. */
  takeHit(attacker, mask) {
    const result = super.takeHit(attacker, mask);
    if (this.death) return result;
    if (this.holder) this.#lost = 0;
    else if (this.isOpen) {
      if (!this.superArmor) this.#close();
    } else if (this.#staggers && result === RESULT.hit) this.#open();
    return result;
  }

  #close() {
    this.#lost = 0;
    this.isOpen = false;
  }

  /** Whatever it was doing. */
  #open() {
    this.stance = STAGGERING;
    Object.assign(this, { nextState: STATE.hurt, nextSlot: CLIP.staggers, thenState: STATE.idle, thenSlot: CLIP.stands });
    this.isOpen = true;
    this.#staggers = false;
    this.mind?.onOpened?.();
    const { audio, fight } = this.world;
    audio?.stopVoice?.();
    fight?.say({ voice: SAY.cry, kind: 2 });
    fight?.say({ line: SAY.opened, kind: 4 });
  }

  /** 0x311410. */
  loseHp(points, attacker) {
    if (this.death || this.losesNoPoints) return;
    this.#quiet = 0;
    this.#heals = false;
    if (this.holder) {
      this.#lost = 0;
      this.#loseInHold(points, attacker);
      return;
    }
    super.loseHp(points, attacker);
    if (!this.superArmor && !this.isOpen) this.#lost += points;
    if (this.#lost < this.world.cmn(0x178) || this.#staggers) return;
    this.#staggers = true;
    this.#lost = 0;
  }

  #loseInHold(points, attacker) {
    if (attacker.rideAction === RIDES) {
      this.changeHp(-points);
      if (this.hp < 1) this.die();
      return;
    }
    this.openHits -= points;
    this.#struckInHold = true;
    if (this.openHits < 1) {
      this.die();
      return;
    }
    this.world.fight?.say({ line: SAY.struck, kind: 4 });
    const slot = CLIP.struck[attacker.technique];
    if (slot) Object.assign(this, { nextState: STATE.hurt, nextSlot: slot, thenState: STATE.idle, thenSlot: this.idleSlot });
  }

  /** 0x311a20. */
  ownMark() {
    if (this.superArmor) return MARK.byDamage;
    if (this.#staggers) return MARK.staggers;
    if (!this.#struckInHold) return MARK.byDamage;
    this.#struckInHold = false;
    return MARK.inHold;
  }

  // Being held

  /** 0x3116c0. */
  getGrabbed(by) { return this.isOpen && !this.superArmor && super.getGrabbed(by); }

  /** 0x311700. */
  letGo() {
    this.isOpen = false;
    super.letGo();
  }

  // Its combinations

  /** 0x3118a0. */
  attack(n) {
    this.#goesOn = false;
    return super.attack(n);
  }

  /** It goes on when it has struck Eva 01, and after a guard or beside her by chance (0x311600). */
  onHitGiven(hit) {
    super.onHitGiven(hit);
    const { victim, result } = hit;
    if (victim.hp < 1 && this.mind) this.mind.target = null;
    if (result === RESULT.guarded) this.#wasGuarded = true;
    if (victim.n === EVA01) this.#goesOn = true;
    if (this.#goesOn && !this.#wasGuarded) return;
    if (this.world.dice.below(2) === 0) return;
    this.#goesOn = true;
    this.#wasGuarded = false;
  }

  /** 0x311720. */
  onEvent(event) {
    if (this.state !== STATE.dying || this.openHits < 1 || !ENDS.has(event.type)) super.onEvent(event);
  }

  askForChain({ need, idleFrame }) {
    const goesOn = this.chainWindow <= 0 && !this.#wasGuarded && this.#goesOn && need <= GOES_ON;
    this.#wasGuarded = false;
    this.#goesOn = false;
    const window = goesOn ? cut(GOES_ON * cut(this.world.cmn(0x70) * 100)) : 0;
    this.chainWait = !goesOn || idleFrame < 0 ? window : idleFrame - this.eventFrame;
    this.chainWindow = Math.min(window, this.chainWait);
  }
}
