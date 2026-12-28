// Number 105, Eva 00 in fights 5 and 6: she stays with the player until the sound angel can be seen, goes for it, and
// strikes once (0x327ab0). Addresses are the original's, SLPM_665.74.

import { AIR_STATE } from '../body.mjs';
import { STATE } from '../states.mjs';
import { ComputerMind } from './computer.mjs';

const EVA01 = 101;
const SOUND_ANGEL = 214;
const ANGEL = 6; // the type
const FAR = 1500; // cm. She wants the player nearer
const KEEP = { run: 300, walk: 150, beside: 150, target: 200 };
const STRIKE = 60; // the clip that nobody guards against, and the one that she strikes with
const FACES = (50 * Math.PI) / 180; // to each side of where the angel looks
const HELPLESS = [STATE.dying, STATE.getUp, STATE.down];
const TOO_FAR = 111; // one of three lines
const SCARED = { voice: 144, line: 150, kind: 3, speaker: 3 }; // he is thrown through the air
const TEXT = 1;
const NOBODY = -1;

export class AngelHunterMind extends ComputerMind {
  getsUp = true;
  #eva = null; // the player's
  #guards = false;
  #hasStruck = false;
  #saidFar = false;
  #isThrown = false;

  constructor(owner) {
    super(owner);
    Object.assign(this.states, { search: { update: () => this.#search() }, fight: { update: () => this.#fight() } });
  }

  /** 0x327d10. */
  start() {
    super.start();
    this.#findEva();
    this.setState('search');
  }

  /** 0x328690. */
  toIdle() { this.setState('search'); }

  /** 0x327df0. */
  targetLost() {
    this.toIdle();
    this.clear();
  }

  #findEva() { this.#eva = this.others(({ n }) => n === EVA01)[0] ?? null; }

  /** After a blow of her own she waits until something has cost her points, or the angel is gone (0x327da0, 0x327dd0). */
  onHitGiven({ victim }) {
    if (victim.n === SOUND_ANGEL) this.#hasStruck = true;
  }

  onHitTaken({ raw }) {
    if (raw !== 0) this.#hasStruck = false;
  }

  onRemoved(other) {
    if (this.#eva === other) this.#eva = null;
    super.onRemoved(other);
  }

  /** 0x327e40. */
  think(dt) {
    if (this.#eva) this.#watchEva();
    else this.#findEva();
    super.think(dt);
  }

  #watchEva() {
    const { state, air } = this.#eva;
    if (!this.#isThrown && state === STATE.hurt && air === AIR_STATE.falling) {
      this.#isThrown = true;
      if (this.arena.draw() % 3 === 1) this.arena.fight?.say(SCARED);
    } else if (air === AIR_STATE.ground) this.#isThrown = false;
  }

  /** Once each time that he is too far away. She draws a line until it can be said (0x3285e0). */
  #complain() {
    const { arena } = this;
    if (!arena.player) return;
    if (!(this.distanceTo(arena.player) > FAR)) this.#saidFar = false;
    else if (!this.#saidFar) {
      const line = TOO_FAR + arena.dice.below(3);
      this.#saidFar = arena.fight?.say({ line, kind: TEXT, speaker: NOBODY }) ?? false;
    }
  }

  // Without an angel

  /** 0x327fc0. */
  #search() {
    const { player } = this.arena;
    this.#hasStruck = false;
    this.#complain();
    if (this.target) this.setState('fight');
    if (!player) return;
    this.target = this.others((one) => one !== player && one.type === ANGEL && !one.death && !this.owner.isFriend(one))[0] ?? null;
    if (this.target) this.faceTarget();
    else if (!this.walks) this.#stayWith(player);
  }

  #stayWith(player) {
    const distance = this.distanceTo(player);
    this.faceCharacter(player);
    if (distance > KEEP.run) this.addFollow(player, { radius: KEEP.beside, run: true });
    else if (distance > KEEP.walk) this.walk(0);
  }

  // With one

  /** 0x328190. */
  #fight() {
    this.#complain();
    if (this.faces || !this.target || HELPLESS.includes(this.owner.state)) return;
    const distance = this.distanceTo(this.target);
    const guardsNow = this.#guard(distance);
    if (this.#guards) this.#guards = guardsNow;
    else if (guardsNow) {
      this.#guards = true;
      return;
    } else if (!this.#strike(distance)) this.#approach(distance);
    this.faceTarget();
  }

  /** Not against the blow all around, which comes too fast (0x3282b0). */
  #guard(distance) {
    const { target } = this;
    if (target.state !== STATE.attack) return false;
    const { motionId, near, far } = target.motionRecord();
    if (motionId === STRIKE || !(near < distance && distance < near + far)) return false;
    return Math.abs(this.angleFromTarget) < FACES && this.owner.guard();
  }

  /** 0x328410. */
  #strike(distance) {
    const { near, far } = this.motionOf(0);
    if (this.#hasStruck || !(near < distance && distance < far)) return false;
    this.owner.attack(0);
    return true;
  }

  /** 0x328500. */
  #approach(distance) {
    if (this.owner.air === AIR_STATE.falling || this.walks) return;
    this.faceTarget();
    if (distance > KEEP.run) this.followTarget({ radius: KEEP.target, run: true });
    else if (distance > KEEP.walk) this.run(0);
  }
}
