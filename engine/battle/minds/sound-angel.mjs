// Number 107, the sound angel in fights 5 and 6: unseen it runs from one point of the town to the next, until the small
// wave of the fork makes it solid. Then it strikes until its time is over, or until somebody has struck it, and is gone
// again (0x326cc0). Addresses are the original's, SLPM_665.74.

import { RESULT } from '../combat.mjs';
import { ComputerMind } from './computer.mjs';

const WAVE = { n: 403, small: 2 }; // `small`: the clip of the one from the knee
const ANSWER = 415; // where it is, for the radar
const TECHNIQUE = { around: 0, ahead: 1, appear: 2, dissolve: 3 };
const DISSOLVES = 63; // the clip
const NEAR = 50; // cm from a point

/** Where it can go from each point of `<point set=SoundRoute>`. From the last one there is only one way. */
const WAYS = [[1, 4], [5, 0], [5, 3], [6, 2], [0, 5], [1, 4, 2], [7, 3, 4], [6]];
const HEARD = { large: 30, least: 120, more: 120 }; // steps until it attacks
const SOLID = 180; // steps

export class SoundAngelMind extends ComputerMind {
  getsUp = true;
  /** Whether a wave tells it anything: only while it runs about. */
  hears = false;
  #wasSmall = true; // the last wave that it heard
  #timer = 0;
  #last = 0; // points
  #next = null;
  #waits = true; // it has just turned to somebody
  #step = 0; // of its going

  constructor(owner) {
    super(owner);
    Object.assign(this.states, {
      wander: { enter: () => this.#setOff(), update: () => this.#wander() },
      wait: { update: (dt) => this.#wait(dt) },
      chase: { update: (dt) => this.#chase(dt) },
      dissolve: { update: () => this.#dissolve() },
    });
  }

  /** 0x326f50. */
  start() {
    super.start();
    this.setState('wander');
  }

  /** 0x327180. */
  toIdle() { this.setState(this.owner.away ? 'wander' : 'chase'); }

  // Unseen

  /** The small wave has thrown it somewhere else (0x3273e0). */
  #setOff() {
    if (this.#wasSmall) {
      this.#last = this.arena.dice.below(WAYS.length);
      this.#next = this.#last;
      this.owner.setPosition(this.#place());
    }
    this.#goOn();
    this.hears = true;
  }

  /** 0x3274c0. */
  #wander() {
    if (!this.owner.away) {
      this.clear();
      this.hears = false;
      this.setState('wait');
    } else if (!this.walks) {
      this.#last = this.#next;
      this.#goOn();
    }
  }

  /** The way is drawn also if it is still on one (0x3271d0). */
  #goOn() {
    const ways = WAYS[this.#last];
    const way = ways.length > 1 ? ways[this.arena.dice.below(ways.length)] : ways[0];
    if (this.#next === this.#last || this.#next === null) this.#next = way;
    this.addPoint(this.#place(), { radius: NEAR, run: true });
  }

  #place() {
    const points = this.arena.fight?.points('SoundRoute') ?? [];
    this.#next = Math.min(this.#next, points.length - 1);
    return points[this.#next] ?? this.owner.position;
  }

  // Seen

  /** Until it has come out of the ground and has looked around (0x327570). */
  #wait(dt) {
    if (this.#wasSmall && this.owner.ignoresAll) return;
    this.target = this.nearestEnemy(() => true);
    this.#timer -= dt;
    if (this.#timer > 0) return;
    if (this.#wasSmall) this.#timer = SOLID;
    this.setState('chase');
    this.faceTarget();
    this.#waits = true;
  }

  /** 0x3276b0. */
  #chase(dt) {
    const { owner } = this;
    this.#timer -= dt;
    if (this.#timer < 0 && !owner.death && owner.attack(TECHNIQUE.dissolve)) {
      this.#step = 2;
      this.setState('dissolve');
      return;
    }
    if (!this.target) return;
    if (!this.faces) {
      if (!this.#waits) {
        if (!this.usableAttacks().length) this.run(0);
        else if (this.#isBehindWall()) return;
        else owner.attack(TECHNIQUE.ahead);
      }
      this.#waits = false;
    }
    this.faceTarget();
  }

  #isBehindWall() {
    const { arena, owner, target } = this;
    const [x, z] = [target.position[0] - owner.position[0], target.position[2] - owner.position[2]];
    const distance = Math.hypot(x, z) || 1;
    return arena.place?.wallAhead(owner.position, [x / distance, 0, z / distance], distance) ?? false;
  }

  /** It strikes all around, and then it goes (0x327910). */
  #dissolve() {
    const { owner } = this;
    if (this.#step === 2) {
      if (!owner.ignoresAll || (owner.player.current && owner.clip.slot === DISSOLVES)) return;
      this.#step = 0;
      this.setState('wander');
      return;
    }
    const technique = this.#step === 0 ? TECHNIQUE.around : TECHNIQUE.dissolve;
    if (owner.ignoresAll) {
      this.#step = 0;
      this.setState('wander');
    }
    if (owner.attack(technique)) this.#step += 1;
  }

  // What it hears and feels

  /** 0x326fb0. */
  onHitTaken({ attacker, blow, result }) {
    if (blow !== 0) {
      if (result === RESULT.hit) this.setState('dissolve');
      return;
    }
    if (!this.owner.ignoresAll || !this.hears || attacker.n !== WAVE.n) return;
    this.#wasSmall = attacker.clip.slot === WAVE.small;
    if (this.#wasSmall) {
      this.owner.attack(TECHNIQUE.appear);
      this.#timer = this.arena.dice.below(HEARD.more) + HEARD.least;
      return;
    }
    this.#answer();
    this.#timer = HEARD.large;
  }

  #answer() {
    const { arena, owner } = this;
    if (arena.effects.some(({ n }) => n === ANSWER)) return;
    const answer = arena.makeEffect(ANSWER, { once: true });
    answer.enqueue({ slot: 1 });
    answer.move({ x: owner.position[0], y: owner.height, z: owner.position[2] });
  }
}
