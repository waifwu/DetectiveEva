// Mind 117, of the first Otsugouki, 106 (0x334d30): it comes, goes round or steps back, strikes, and leaps off when
// it is hit on its way. With few points left it fights in another way. Addresses are the original's, SLPM_665.74.

import { cut } from '../clock.mjs';
import { STATE } from '../states.mjs';
import { OtsuMind } from './otsu.mjs';

const RADIAN = Math.PI / 180;
const SECOND = cut(1 / 60); // of a step
const EVA = 5; // the type
const WALL = [300, 1000]; // cm, for `wallBehindTarget`
const NEAR = 300; // cm: from here it strikes with a combination, and it wants as much room for a step
const STROLL = { length: 500, radius: 100, time: 2.5 };
const WALK = 1; // second
const COMBO = 3; // blows
const PATIENCE = 180; // steps, while the target lies
const LEAP = 2.5; // times the usual strength

/** `[from this chance on, way, blow]`: one of the two is chosen, by the points that it has left. */
const PLANS = {
  strong: [[0.8, 0, 2], [0.5, 0, 1], [0.3, 2, 0], [0, 1, 0]],
  weak: [[0.8, 0, 3], [0.7, 0, 2], [0.5, 0, 1], [0.4, 6, 0], [0.3, 5, 0], [0.2, 4, 0], [0, 3, 0]],
};
const WEAK = 0.3;

/**
 * By way, the direction it would like to go, the other one, and the blow it strikes when both are blocked. For 1 and
 * 2 ahead is a walk instead of a step.
 */
const WAYS = [null, [0, 3, 1], [3, 0, 2], [0, 3, 1], [3, 0, 2], [2, 1, 3], [1, 2, 3]];

export class FirstOtsuMind extends OtsuMind {
  #timer = 0; // seconds
  #way = 0;
  #blow = 0; // 1 near, 2 far, 3 both one after the other
  #blowsLeft = 0; // of a combination
  #strikeStage = 0;
  #second = false;
  #strolls = false; // it walks to the target
  #stepped = false;
  #minds = false; // the distance
  #upAgain = false;
  #direction = 0;
  #technique = 0;
  #delay = 0;

  constructor(owner) {
    super(owner);
    const stand = () => this.stand();
    Object.assign(this.states, {
      search: { enter: () => this.#enterSearch(), update: () => this.#search(), exit: stand },
      choose: { enter: () => this.#plan(0, 0), update: () => this.#choose() },
      move: { enter: () => this.#enterMove(), update: () => this.#move(), exit: () => this.#leaveMove() },
      strike: { enter: () => this.#enterStrike(), update: (dt) => this.#strike(dt), exit: stand },
      leap: { enter: stand, update: () => this.#leapAway(), exit: stand },
    });
  }

  /** 0x335340. */
  start() {
    super.start();
    this.setState('search');
  }

  /** 0x336dd0. */
  toIdle() { this.setState('choose'); }

  /** 0x3353c0. */
  onHitGiven() {
    this.#blowsLeft -= 1;
    if (this.#blowsLeft >= 1) return;
    this.setState('move');
    this.chains = false;
  }

  /** 0x335380. */
  onHitTaken() {
    if (this.#strolls) this.setState('leap');
    this.#strolls = false;
  }

  #plan(way, blow) {
    this.#way = way;
    this.#blow = blow;
  }

  #startStrike() {
    this.setState('strike');
    this.#blowsLeft = 0;
    this.#strikeStage = 0;
  }

  /** The beginning of all states but the first. */
  #hasTarget() {
    if (this.target && !this.target.death) return true;
    this.target = null;
    this.setState('search');
    return false;
  }

  /** The states after `choose` end when it has fallen and got up (0x335c10, 0x336090). */
  #isInterrupted() {
    if (!this.#hasTarget()) return true;
    if (this.gotUp) this.setState('choose');
    return this.gotUp;
  }

  /** As soon as it can, from one stage to the next. */
  #turnsToTarget() {
    if (!this.owner.isFree) return false;
    this.faceTarget();
    return true;
  }

  // Looks for somebody, and wanders about while a wall is behind that one

  #enterSearch() {
    this.stand();
    this.#timer = 0;
  }

  /** 0x335710. */
  #search() {
    this.target ??= this.others(({ type, death }) => type === EVA && !death)[0] ?? null;
    if (!this.target) return;
    if (!this.wallBehindTarget(...WALL)) {
      this.setState('choose');
      return;
    }
    if (this.walks) {
      this.#timer = cut(this.#timer - SECOND);
      if (this.#timer > 0) return;
      this.clear();
    }
    this.#wander();
  }

  /** Tries another way in the next step if there is a wall in this one (0x335410). */
  #wander() {
    const { owner, target, arena: { dice, place } } = this;
    if (target.death) return;
    const angle = (dice.below(180) - 80) * RADIAN;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const [x, y, z] = this.ahead;
    const way = [x * cos + z * sin, y, z * cos - x * sin];
    const length = (dice.next() + 0.5) * 2 ** -32 * STROLL.length;
    if (place.wallAhead(owner.position, way, length)) return;
    this.addPoint(owner.position.map((part, i) => part + way[i] * length), { radius: STROLL.radius, run: true });
    this.#timer = cut(STROLL.time + dice.next() * 2 ** -32);
  }

  // Decides what to do next

  /** 0x335890. */
  #choose() {
    if (!this.#hasTarget()) return;
    if (this.wallBehindTarget(...WALL)) {
      this.setState('search');
      return;
    }
    const { owner } = this;
    if (!owner.isFree) this.faceTarget();
    const chance = this.arena.draw() * 2 ** -32;
    if (this.gotUp) {
      this.#plan(2, 0);
      this.gotUp = false;
      this.#upAgain = true;
    } else {
      const plans = owner.hp / owner.hpMax > WEAK ? PLANS.strong : PLANS.weak;
      const [, way, blow] = plans.find(([from]) => chance >= from);
      this.#plan(way, blow);
    }
    if (this.#way > 0) this.setState('move');
    else this.#startStrike();
  }

  // Goes a little

  #enterMove() {
    this.stand();
    this.#direction = 0;
    this.#stepped = false;
    this.#timer = 0;
    if (this.#upAgain) this.stage = 2;
    this.#upAgain = false;
  }

  #leaveMove() {
    this.#strolls = false;
    this.stand();
  }

  /** 0x335c10. */
  #move() {
    if (this.#isInterrupted()) return;
    if (this.stage === 0) {
      if (!this.#turnsToTarget()) return;
      this.stage = 1;
    }
    if (this.stage === 1) {
      if (this.faces || !this.#findWay()) return;
      this.stage = 2;
    }
    if (this.#strolls) this.#stroll();
    else if (!this.#stepped) {
      this.step(this.#direction);
      this.#stepped = true;
    } else if (this.owner.state !== STATE.step) this.setState('choose');
  }

  /** False if there is none, and it strikes instead. */
  #findWay() {
    if (this.#way === 0) return true;
    const [first, other, blow] = WAYS[this.#way];
    const direction = [first, other].find((one) => !this.isBlocked(one, NEAR));
    if (direction === undefined) {
      this.#plan(0, blow);
      this.#startStrike();
      return false;
    }
    this.#direction = direction;
    if (direction === 0 && this.#way < 3) {
      this.#strolls = true;
      this.#timer = WALK;
    }
    return true;
  }

  #stroll() {
    this.walk(this.#direction);
    this.#timer = cut(this.#timer - SECOND);
    if (this.#timer < 0 || this.distanceTo(this.target) <= this.motionOf(0).far) this.setState('choose');
  }

  // Strikes, near by with a combination

  #enterStrike() {
    this.stand();
    this.#second = false;
    this.#minds = true;
    this.#delay = PATIENCE;
  }

  /** 0x336090. */
  #strike(dt) {
    if (this.#isInterrupted()) return;
    const { owner } = this;
    if (owner.isFree && this.wallBehindTarget(...WALL)) {
      this.setState('search');
      return;
    }
    if (this.#strikeStage < 7) this.#prepare(dt);
    else if (this.#strikeStage === 7 && owner.state !== STATE.attack) {
      if (this.#blow === 3 && !this.#second) {
        this.#second = true;
        owner.attack(1);
        return;
      }
      this.setState('choose');
      this.#strikeStage += 1;
    }
  }

  /** Stages 0, 2 and 5 turn to the target, 1, 3 and 6 wait until it looks there and then go on. */
  #prepare(dt) {
    if ([0, 2, 5].includes(this.#strikeStage)) {
      if (!this.#turnsToTarget()) return;
      this.#strikeStage += 1;
    }
    if (this.faces) return;
    if (this.#strikeStage === 1) {
      this.#chooseBlow();
      this.#strikeStage = 2;
      this.#prepare(dt);
    } else if (this.#strikeStage === 6) {
      if (!this.#waits(dt) && this.owner.attack(this.#technique)) this.#strikeStage = 7;
    } else if (this.#minds && this.distanceTo(this.target) > this.motionOf(this.#technique).far) {
      this.step(0);
      this.#strikeStage = 2;
    } else this.#strikeStage = 5;
  }

  #chooseBlow() {
    if (this.distanceTo(this.target) < NEAR) {
      this.#blowsLeft = COMBO;
      this.#minds = false;
      this.chains = true;
      this.#technique = this.#blow === 1 ? 0 : 3;
    } else {
      this.#technique = this.#blow === 1 ? 1 : 2;
      if (this.#blow === 3) this.#minds = false;
    }
  }

  #waits(dt) {
    if (!(this.#delay > 0) || ![STATE.down, STATE.getUp].includes(this.target.state)) return false;
    this.#delay -= dt;
    return true;
  }

  // Away over the head of the target

  /** 0x3364a0. */
  #leapAway() {
    if (!this.#hasTarget()) return;
    const { owner, target } = this;
    if (this.stage === 0) {
      if (!owner.isFree) return;
      const [x, z] = [0, 2].map((i) => target.position[i] - owner.position[i]);
      if (!this.leap([x, Math.hypot(x, z), z], LEAP)) return;
      this.stage = 1;
    }
    if (this.stage === 1) {
      if (!this.#turnsToTarget()) return;
      this.stage = 2;
    }
    if (this.faces || this.stage !== 2) return;
    this.setState('choose');
    this.stage = 3;
  }
}
