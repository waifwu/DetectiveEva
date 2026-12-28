// Number 104, Eva 00 in fight 4: she looks for the sound angel near the player, and fights it as long as the cello
// makes it solid (0x325e20). Addresses are the original's, SLPM_665.74.

import { AIR_STATE } from '../body.mjs';
import { STATE } from '../states.mjs';
import { ComputerMind } from './computer.mjs';

const SOUND_ANGEL = 214;
const ALL_AROUND = 0; // the angel's technique
const FACES = (80 * Math.PI) / 180; // to each side of where the angel looks
const FAR = 400; // cm from the player, then she goes to him
const KEEP = { player: 300, target: 90, beside: 70 };
const THING = { near: 120, angle: Math.PI / 6 }; // one in her way
const DRIFT = 3; // cm in a step, in the air
const SECOND = 60;

export class MusicReiMind extends ComputerMind {
  getsUp = true;
  #waits = 0; // steps until she goes to the player
  #back = [0, 0, 0]; // where she jumps from

  constructor(owner) {
    super(owner);
    Object.assign(this.states, { search: { update: (dt) => this.#search(dt) }, fight: { update: () => this.#fight() } });
  }

  /** 0x325fc0. */
  start() {
    super.start();
    this.setState('search');
  }

  /** 0x326000. */
  #search(dt) {
    const { target, arena: { player } } = this;
    if (target && !target.dissolved) {
      this.clear();
      this.setState('fight');
      return;
    }
    let distance = 0;
    if (target && player) {
      this.faceCharacter(player);
      distance = this.distanceTo(player);
    }
    if (player && !player.death && this.#leapsTo(player)) return;
    if (this.walks) return;
    this.target ??= this.others(({ n, death }) => n === SOUND_ANGEL && !death)[0] ?? null;
    this.#waits -= dt;
    if (!(this.#waits < 0)) return;
    if (player && distance > FAR) this.addPoint([...player.position], { radius: KEEP.player });
    this.#waits = ((this.arena.draw() % 5) + 4) * SECOND;
  }

  /** 0x326260. */
  #fight() {
    const { owner, target, arena: { player } } = this;
    if (!target) {
      this.setState('search');
      return;
    }
    if (target.dissolved && owner.state !== STATE.jump) {
      this.clear();
      this.setState('search');
      return;
    }
    if (owner.state === STATE.down || owner.state === STATE.getUp) return;
    this.faceTarget();
    const distance = this.distanceTo(target);
    if (this.stage === 1) {
      if (!this.#guard(distance)) this.stage = 0;
      return;
    }
    if (this.#leapsTo(target)) return;
    if (this.#guard(distance)) this.stage = 1;
    else if (player && !player.death && !this.#strike(distance)) this.#approach(distance);
  }

  /** The blow all around only if it looks at her (0x326410). */
  #guard(distance) {
    const { target } = this;
    if (target.state !== STATE.attack) return false;
    const { near, far } = target.motionRecord();
    if (!(near < distance && distance < near + far)) return false;
    if (Math.abs(this.angleFromTarget) >= FACES && target.technique === ALL_AROUND) return false;
    if (!this.owner.guard()) return false;
    this.clear();
    return true;
  }

  /** Whether she is near enough. She may not be free to do it (0x3267e0). */
  #strike(distance) {
    const { near, far } = this.motionOf(0);
    if (!(near <= distance && distance <= near + far)) return false;
    if (this.owner.air !== AIR_STATE.falling) this.owner.attack(0);
    return true;
  }

  /** 0x3268e0. */
  #approach(distance) {
    if (this.owner.air === AIR_STATE.falling || this.walks) return;
    this.faceTarget();
    if (distance > KEEP.target) this.followTarget({ radius: KEEP.beside, run: true });
  }

  /** Over a thing that stands between, on towards `one` in the air. Whether that is what she does now (0x326560). */
  #leapsTo(one) {
    const { owner, arena } = this;
    if (owner.state === STATE.jump) {
      if (owner.air === AIR_STATE.falling) owner.want = owner.want.map((part, i) => part - this.#back[i] * DRIFT);
      return true;
    }
    const isInTheWay = (thing) => !thing.away && Math.hypot(...thing.position.map((part, i) => part - owner.position[i])) < THING.near
      && Math.abs(this.angleTo(thing)) < THING.angle;
    if (!arena.objects.some(isInTheWay)) return false;
    const [x, z] = [0, 2].map((i) => owner.position[i] - one.position[i]);
    const length = Math.hypot(x, z) || 1;
    this.#back = [x / length, 0, z / length];
    this.leap([0, 1, 0]);
    return true;
  }
}
