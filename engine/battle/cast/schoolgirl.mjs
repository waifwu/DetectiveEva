// The schoolgirl of fight 1, 213, with the two arms that suck Rei out (`feelers.mjs`). Blows don't hurt her. Her arms
// have to be pulled out of Rei, both within half a minute. Addresses are the original's, SLPM_665.74.

import { HIT, Solids } from '../../../formats/hits.mjs';
import { RESULT } from '../combat.mjs';
import { Fighter } from '../fighter.mjs';

const FEELER = 301;
const FIRST_TAG = 100; // the arms grow from her nodes 101 and 102, and into Rei's with the same numbers
const ARM_OF = [1, 2, 1, 2]; // by technique
const WALL = { height: 100, half: [5, 60, 0] };
const VOICE = { first: 137, sticks: 136 };
const LINE = { useless: 31, stillUseless: 32 };
const KIND = { text: 1, voice: 2, textAtOnce: 4 }; // as in `speech.mjs`
const HITS = { useless: 5, stillUseless: 10 };

export class Schoolgirl extends Fighter {
  #hasSpoken = false;
  #withdraw = -1; // frames since Rei has died
  #bodyHits = 0;
  #wall = new Solids({
    nodes: [{ bone: 0, mask: HIT.wall, shapes: [{ box: true, center: [0, WALL.height, 0], half: [...WALL.half], radius: 0 }] }],
  }, HIT.wall);

  /** The first is on her left. */
  arms = [1, 2].map(() => this.world.create({ n: FEELER, set: 1, girl: this }));
  /** Rei, from `attach` on. */
  victim = null;
  /** `1 << n` for each arm, 1 or 2, that sticks in her. */
  stuckBits = 0;

  get loading() { return super.loading || this.arms.some((arm) => arm.loading); }

  catchUp() {
    for (const arm of this.arms) arm.catchUp();
    super.catchUp();
  }

  /** What can be hit are first her body, then the arms (0x315ca0). */
  setUp() {
    super.setUp();
    for (const arm of this.arms) this.shapes.join(arm.links, arm.linkFrame);
    this.hull?.join(this.#wall, () => (this.victim ? this.base() : null));
    const { characters } = this.world;
    characters.push(...this.arms.filter((arm) => !characters.includes(arm)));
  }

  /** 0x315d80. */
  update(dt) {
    super.update(dt);
    if (!this.#hasSpoken) this.#hasSpoken = this.#say({ voice: VOICE.first, kind: KIND.voice });
    this.arms.forEach((arm, i) => !arm.gone && arm.follow(this.nodePosition([0, 0, 0], FIRST_TAG + 1 + i), dt));
    if (this.#withdraw >= 0) this.#drawBack(dt);
    if (this.victim) this.#stretchWall();
  }

  #say(request) { return this.world.fight?.say(request) ?? false; }

  /** One after the other. */
  #drawBack(dt) {
    this.#withdraw += dt;
    this.arms.forEach((arm, i) => { if (this.#withdraw >= this.world.cmn(0xdc + 4 * i)) arm.drawIn(); });
  }

  /** Nobody can walk through between the two. */
  #stretchWall() {
    const [x, z] = [0, 2].map((i) => this.position[i] - this.victim.position[i]);
    const half = Math.hypot(x, z) / 2;
    const [solid] = this.#wall.list;
    solid.from[2] = -half;
    solid.half[2] = half;
    solid.reach = Math.hypot(...solid.half);
  }

  // The arms

  /** Rei or nobody (0x316100). */
  attach(victim) {
    this.arms.forEach((arm, i) => arm.aimAt(victim, FIRST_TAG + 1 + i));
    this.victim = victim;
    if (victim) victim.girl = this;
  }

  feelerStuck(arm) {
    const n = this.arms.indexOf(arm) + 1;
    if (!this.victim) return;
    this.victim.attach?.(n);
    this.stuckBits |= 1 << n;
    if (this.#hasSpoken) this.#say({ voice: VOICE.sticks, kind: KIND.voice });
  }

  feelerLeft(arm) {
    const n = this.arms.indexOf(arm) + 1;
    if (this.victim) {
      this.victim.detach?.(n);
      this.stuckBits &= ~(1 << n);
    }
    this.hurtPart(0);
  }

  /** How many are out of Rei at the moment, and without points (0x316320). */
  get pulledArms() { return this.arms.filter(({ hp }, i) => hp === 0 && !(this.stuckBits & (2 << i))).length; }

  /** Rei has died. */
  withdraw() { this.#withdraw = 0; }

  #drawIn() {
    for (const arm of this.arms) arm.drawIn();
  }

  onRemoved(other) {
    if (other === this.victim) {
      this.#drawIn();
      this.attach(null);
    }
    super.onRemoved(other);
  }

  die() {
    this.#drawIn();
    super.die();
  }

  /** Which arm the shapes have met that met last, if it was one. */
  get #touched() {
    const solid = this.world.touching?.[1];
    return this.arms.find(({ links }) => links.list.includes(solid));
  }

  touchesCharacter(other) { return other === this.victim; }

  // Striking

  /** Not with an arm that is held or has no points. One that isn't in Rei stays where it is (0x3166d0). */
  attack(n) {
    const arm = this.arms[ARM_OF[n] - 1];
    if (arm && (arm.holder || arm.hp === 0)) return false;
    if (!super.attack(n)) return false;
    arm?.strike(n);
    return true;
  }

  // Being hit and held

  /** Only what has hit all of her is known (0x316380). */
  alreadyHitBits(attacker) {
    return this.arms.reduce((bits, arm) => bits & arm.alreadyHitBits(attacker), super.alreadyHitBits(attacker));
  }

  /** 0x316400. */
  takeHit(attacker, mask) {
    const arm = this.#touched;
    if (arm) {
      const result = arm.takeBlow(attacker, mask, this.world.touching[1]);
      this.mind?.onHitTaken({ attacker, victim: arm, result: 0, blow: 0, real: 0, raw: 0 });
      return result;
    }
    const result = super.takeHit(attacker, mask);
    if (result === RESULT.hit) this.#explain();
    return result;
  }

  /** What to do instead. The line has no picture and closes by itself, and only then comes the big text. */
  #explain() {
    this.#bodyHits += 1;
    if (this.#bodyHits === HITS.useless) {
      this.#say({ line: LINE.useless, kind: KIND.text });
      if (this.world.fight) this.world.fight.speech.hintsAfter = true;
    } else if (this.#bodyHits === HITS.stillUseless) {
      this.#say({ line: LINE.stillUseless, kind: KIND.textAtOnce });
    }
  }

  getGrabbed(by) { return this.#touched?.getCaught(by) ?? false; }

  letGo() {
    for (const arm of this.arms) arm.release();
  }

  limitHolder(way) { this.arms.find(({ holder }) => holder)?.limit(way); }
}
