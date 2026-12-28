// Mind 121, of the complete Otsugouki, 107 (0x336ef0): it steps about, strikes from near by, and goes up into the air to
// dive at its target. With few points left it also shoots from up there. Addresses are the original's, SLPM_665.74.

import { STATE } from '../states.mjs';
import { turnAlong } from '../turns.mjs';
import { OtsuMind } from './otsu.mjs';

const EVA = 5; // the type
const WALL = [300, 1500]; // cm, for `wallBehindTarget`
const NEAR = 300; // cm: from here it strikes with a combination, and it wants as much room for a step
const HOVER = { low: 50, high: 500, step: 60 }; // cm, and the most in a step
const REST = 50; // steps before it begins
const PATIENCE = 180; // steps, while the target lies, unless the table says something else
const COMBO = { technique: 1, blows: 3 };
const BLOW = { dive: 0, beam: 2, punch: 3, charge: 4, down: 8, up: 9 }; // techniques
const [AHEAD, LEFT, RIGHT, BACK] = [0, 1, 2, 3];

/** `[from this chance on, what it does]`, by the points that it has left. */
const PLANS = {
  strong: [[0.9, 'climb'], [0.7, 'charge'], [0.4, 'punch'], [0.3, 'aside'], [0.2, 'retreat'], [0, 'approach']],
  weak: [[0.9, 'climb'], [0.7, 'shoot'], [0.5, 'charge'], [0.3, 'punch'], [0.2, 'aside'], [0.1, 'retreat'], [0, 'approach']],
};
const WEAK = 0.3;
/** Where it steps while it can't get at its target. */
const WANDERS = [[0.9, RIGHT], [0.8, LEFT], [0.6, BACK], [-1, AHEAD]];

export class FinalOtsuMind extends OtsuMind {
  #timer = REST;
  #patience = PATIENCE;
  #plan = null; // the name of what it does
  #step = 0; // how far that has come. It goes on where it was after a while in another state
  #technique = 0;
  #blowsLeft = 0; // of a combination
  #isHigh = false;
  #delay = 0;

  /** For the dive of its owner: where to, 1 long, and how it is turned when it lands. */
  diveWay = [0, 0, 0];
  landingTurn = [0, 0, 0, 1];

  #plans = {
    approach: () => this.#moveOff(() => this.#approach()),
    retreat: () => this.#moveOff(() => this.#retreat()),
    aside: () => this.#moveOff(() => this.#goAside()),
    punch: (dt) => this.#strike(BLOW.punch, dt),
    charge: (dt) => this.#strike(BLOW.charge, dt),
    shoot: (dt) => this.#shoot(dt),
    climb: () => this.#climb(),
    dive: (dt) => this.#dive(dt),
  };

  constructor(owner) {
    super(owner);
    this.states.search = { update: (dt) => this.#search(dt) };
    this.states.act = { update: (dt) => this.#act(dt) };
  }

  /** 0x3370e0. */
  start() {
    super.start();
    this.#hoverAt(HOVER.low);
    const patience = this.arena.cmn(0x1e8);
    if (patience > 0) this.#patience = patience;
    this.setState('search');
  }

  /** 0x338800. */
  toIdle() { this.setState('search'); }

  /** 0x337160. */
  onHitGiven() {
    const { owner } = this;
    if (this.chains) {
      this.#blowsLeft -= 1;
      if (this.#blowsLeft < 1) this.chains = false;
    }
    if (this.#plan === 'dive' && this.#step === 3 && owner.land()) owner.endDive();
  }

  /** 0x3371e0. */
  onHitTaken() {
    if (this.#plan === 'dive') this.owner.endDive();
  }

  /** Its owner tells it. */
  onDiveOver() { this.#step = 4; }

  #hoverAt(height) {
    this.owner.hoverHeight = height;
    this.owner.hoverStep = HOVER.step;
    this.#isHigh = height === HOVER.high;
  }

  // Looks for somebody, and steps about while a wall is behind that one

  /** 0x337210. */
  #search(dt) {
    this.target ??= this.others(({ type, death }) => type === EVA && !death)[0] ?? null;
    if (!this.target) return;
    if (this.#timer > 0) {
      this.#timer -= dt;
      if (this.#timer >= 0) return;
    }
    if (!this.wallBehindTarget(...WALL)) {
      this.setState('act');
      this.owner.vanish(false);
    } else if (this.owner.state !== STATE.step) {
      this.stopFacing();
      this.#wander();
    }
  }

  /** 0x337700. */
  #wander() {
    const { owner } = this;
    if (owner.isFree) this.faceTarget();
    const chance = this.arena.dice.next() * 2 ** -32;
    const [, direction] = WANDERS.find(([from]) => chance > from);
    const [x, y, z] = owner.position;
    if (y > HOVER.high) owner.setPosition([x, HOVER.high, z]);
    this.step(direction);
  }

  // Does one thing after the other

  /** 0x337350. */
  #act(dt) {
    const { owner } = this;
    if (owner.state !== STATE.attack && (!this.target || this.wallBehindTarget(...WALL))) {
      this.setState('search');
      owner.vanish(false);
      return;
    }
    if (!this.target) return; // the blow goes on, even if there is nobody left
    if (!this.#plan) this.#choose();
    if (this.gotUp) this.#startAnew();
    this.#plans[this.#plan](dt);
  }

  #choose() {
    const chance = this.arena.draw() * 2 ** -32;
    const plans = this.owner.hp / this.owner.hpMax > WEAK ? PLANS.strong : PLANS.weak;
    [, this.#plan] = plans.find(([from]) => chance >= from);
    this.#delay = this.#patience;
  }

  /** It has been on the ground: away from there. */
  #startAnew() {
    if (this.#isHigh) this.#hoverAt(HOVER.low);
    this.#blowsLeft = 0;
    this.#plan = 'retreat';
    this.#step = 1;
    this.stopFacing();
    this.gotUp = false;
  }

  #finish() {
    this.#plan = null;
    this.#step = 0;
  }

  /** Does something else instead, from its beginning. */
  #turnTo(plan) {
    this.#plan = plan;
    this.#step = 0;
  }

  /** As soon as it can. */
  #turnsToTarget() {
    if (!this.owner.isFree) return false;
    this.faceTarget();
    this.#step += 1;
    return true;
  }

  /** The end of all that has a clip: it goes on once its owner has left that state. */
  #finishAfter(state) {
    if (this.owner.state !== state) this.#finish();
  }

  // Steps

  /** `choose` takes the step or turns to something else. */
  #moveOff(choose) {
    if (this.#step === 0) this.#turnsToTarget();
    else if (this.#step === 1) {
      if (!this.faces) choose();
    } else this.#finishAfter(STATE.step);
  }

  #stepTo(direction) {
    this.step(direction);
    this.#step += 1;
  }

  /** 0x337850. */
  #approach() {
    if (this.distanceTo(this.target) > NEAR) this.#stepTo(AHEAD);
    else if (this.isBlocked(BACK, NEAR)) this.#turnTo('punch');
    else this.#stepTo(BACK);
  }

  /** 0x337960. */
  #retreat() {
    if (!this.isBlocked(BACK, NEAR)) this.#stepTo(BACK);
    else if (this.distanceTo(this.target) > NEAR) this.#stepTo(AHEAD);
    else this.#turnTo('charge');
  }

  /** Only towards a wall. The original has it so, probably by mistake (0x337a90). */
  #goAside() {
    const direction = [RIGHT, LEFT].find((one) => this.isBlocked(one, NEAR));
    if (direction === undefined) this.#turnTo('punch');
    else this.#stepTo(direction);
  }

  // Blows

  /** Near by a combination, else `technique`. From up in the air it dives instead (0x337ba0, 0x337e10). */
  #strike(technique, dt) {
    if (this.#step === 0) {
      if (this.#isHigh) {
        this.#turnTo('dive');
        return;
      }
      this.#technique = this.distanceTo(this.target) < NEAR ? COMBO.technique : technique;
      this.#step = 1;
    } else if (this.#step < 3) this.#comeNear();
    else if (this.#step === 3) this.#turnsToTarget();
    else if (this.#step === 4) {
      if (this.faces || !this.#strikes(dt) || this.#technique !== COMBO.technique) return;
      this.#blowsLeft = COMBO.blows;
      this.chains = true;
    } else this.#finishAfter(STATE.attack);
  }

  /** Steps 1 and 2: turns to the target, and steps ahead until the blow reaches it. */
  #comeNear() {
    if (this.#step === 1 && !this.#turnsToTarget()) return;
    if (this.faces) return;
    if (this.distanceTo(this.target) > this.motionOf(this.#technique).far) {
      this.step(AHEAD);
      this.#step = 1;
    } else this.#step = 3;
  }

  /** Waits a while if the target lies. True if it has begun its blow. */
  #strikes(dt) {
    if (this.#delay > 0 && [STATE.down, STATE.getUp].includes(this.target.state)) {
      this.#delay -= dt;
      return false;
    }
    if (!this.owner.attack(this.#technique)) return false;
    this.#step += 1;
    return true;
  }

  /** Only from up in the air. The beam follows the target (0x338080). */
  #shoot(dt) {
    if (this.#step === 0) {
      if (!this.#isHigh) {
        this.#turnTo('climb');
        return;
      }
      this.#aim({ steepest: true });
      this.#technique = BLOW.beam;
      this.#step = 1;
    } else if (this.#step < 3) this.#comeNear();
    else if (this.#step === 3) {
      if (!this.faces) this.#strikes(dt);
    } else {
      this.#aim({ steepest: true });
      this.#finishAfter(STATE.attack);
    }
  }

  /** Looks at the target at once, up or down too (0x3386a0). */
  #aim({ steepest = false } = {}) {
    const back = this.ahead.map((part) => -part);
    if (steepest) {
      [0x1e0, 0x1e4].forEach((offset, i) => {
        const most = this.arena.cmn(offset);
        back[i] = Math.min(Math.max(back[i], -most), most);
      });
    }
    this.owner.setTurn(turnAlong(back));
  }

  // Up and down

  /** 0x338290. */
  #climb() {
    const { owner } = this;
    if (this.#step === 0) {
      if (!owner.isFree) return;
      if (this.distanceTo(this.target) < NEAR) this.step(BACK);
      this.#step = 1;
    } else if (this.#step === 1) {
      if (owner.state === STATE.step || !owner.attack(this.#isHigh ? BLOW.down : BLOW.up)) return;
      this.#hoverAt(this.#isHigh ? HOVER.low : HOVER.high);
      this.#step = 2;
    } else this.#finishAfter(STATE.attack);
  }

  /** It waits in step 3 until its owner has come down or somebody was in the way (0x3383f0). */
  #dive(dt) {
    const { owner, target } = this;
    if (this.#step === 0) {
      this.#technique = BLOW.dive;
      this.#step = 1;
    } else if (this.#step === 1) {
      if (!owner.isFree) return;
      this.#aim();
      this.#step = 2;
    } else if (this.#step === 2) {
      if (!this.#strikes(dt)) return;
      this.diveWay = this.ahead;
      const [x, , z] = this.ahead;
      this.landingTurn = turnAlong([-x, 0, -z]);
    } else if (this.#step === 4 && owner.state !== STATE.attack) {
      this.#hoverAt(HOVER.low);
      this.#finish();
    }
  }
}
