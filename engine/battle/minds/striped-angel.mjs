// Number 110, the angel of the tutorial: it walks along the stripes of the town, sucks a house out and stands there in
// its place, or sucks at Eva 01 and becomes like her (0x322d50). It begins only after the last lesson. Addresses are the
// original's, SLPM_665.74.

import { SHAPE } from '../cast/striped-angel.mjs';
import { STATE } from '../states.mjs';
import { blowAlong, joined, turnAlong, turnOfYaw } from '../turns.mjs';
import { ComputerMind } from './computer.mjs';

const RADIAN = Math.PI / 180;
const FIGHTER = 4; // the types from here up
const LAST_LESSON = 3;
const ROUTES = ['StripeRoute0', 'StripeRoute1'];
const POINT = { walks: 20, runs: 50 }; // cm, near enough
const HOUSE = { near: 100, count: 7 };
const SEES = { far: 300, angle: 120 * RADIAN }; // to each side
const LOST = 600; // cm
// Shares of its points, once each. 18 of 60 is less than 0.3 in the original, whose division cuts off, 42 not less than 0.7
const FLEES = { at: [0.7, 0.3000001], far: 1600 };
const TECHNIQUE = { feeler: 0, sucks: 1, letsGo: 2, blows: 3 };
const AFTER_LYING = 180; // steps
const PERIOD = 90; // steps between two blows of the false Eva
const GUARDS = { steps: 60, angle: 70 * RADIAN };
const STEPS = { back: 3, angle: 80 * RADIAN };
const SUCKING = { turn: 30 * RADIAN, speed: 10 }; // cm in a step

const minus = (a, b) => a.map((part, i) => part - b[i]);
const dot = (a, b) => a.reduce((sum, part, i) => sum + part * b[i], 0);

/** Where `place` comes nearest to the way from `a` to `b`, and whether that is on it, or only at its beginning (0x323cd0). */
function nearestOnWay(place, a, b) {
  const way = minus(b, a);
  const length = Math.hypot(...way);
  const along = length > 0 ? dot(minus(place, a), way) / length : -1;
  if (along < 0) return { distance: Math.hypot(...minus(a, place)), isOnIt: false };
  const point = along > length ? b : a.map((part, i) => part + (way[i] / length) * along);
  return { distance: Math.hypot(...minus(point, place)), isOnIt: true };
}

export class StripedAngelMind extends ComputerMind {
  getsUp = true;
  #routes = [];
  #route = null;
  #index = 0;
  #wanted = SHAPE.own;
  #steppedBack = false;
  #nextBlow = 0; // steps
  #guard = 0;
  #hasThrown = false;
  #house = 0;
  #wasThere = null; // the house that it can't use again before another one
  #cloud = null;
  #fled = 0;

  constructor(owner) {
    super(owner);
    Object.assign(this.states, {
      wait: { update: () => { if (this.#mayAct) this.setState('roam'); } },
      roam: { enter: () => this.#setOff(), update: () => this.#roam() },
      fight: { update: (dt) => this.#fight(dt) },
      decide: { update: () => this.#decide() },
      feeler: { enter: () => this.stand(), update: () => this.#reachOut(), exit: () => this.#takeFeelerIn() },
      suck: { enter: () => { this.#hasThrown = false; }, update: (dt) => this.#suck(dt), exit: () => this.#letGo() },
      house: { enter: () => this.#faceHouse(), update: () => this.#suckHouse() },
      change: { enter: () => this.#change(), update: () => this.#waitForCloud() },
      flee: { enter: () => this.#runOff(), update: () => this.#flee() },
    });
  }

  #points(name) { return this.arena.fight?.points(name) ?? []; }

  /** 0x3232d0. */
  start() {
    super.start();
    this.#routes = ROUTES.map((name) => this.#points(name));
    this.setState('wait');
  }

  get #mayAct() { return this.arena.fight?.tutorial?.allows(LAST_LESSON) ?? true; }

  /** 0x3234b0. */
  think(dt) {
    super.think(dt);
    const { owner } = this;
    if (this.state === 'idle') {
      this.clear();
      if (owner.state === STATE.idle) {
        this.setState('fight');
        return;
      }
    }
    if (owner.shape !== SHAPE.own || !(owner.hp / owner.hpMax < FLEES.at[this.#fled])) return;
    this.#fled += 1;
    this.setState('flee');
  }

  /** 0x323410. */
  onHitTaken({ attacker }) {
    const { owner } = this;
    if (owner.state !== STATE.guard) {
      if (owner.shape !== SHAPE.own) this.#becomes(SHAPE.own);
      else if (this.state !== 'wait' && attacker.type >= FIGHTER) {
        this.target = attacker;
        this.setState('fight');
      }
    }
    owner.takeFeelerIn();
  }

  #becomes(shape) {
    this.#wanted = shape;
    this.setState('change');
  }

  // On its way

  /** 0x3235f0. */
  #setOff() {
    this.#guard = 0;
    if (this.owner.shape === SHAPE.house) this.stand();
    else this.#findRoute();
  }

  #findRoute() {
    if (!this.#route) {
      this.#route = this.#routes[this.arena.dice.below(this.#routes.length)];
      this.#index = 0;
    } else {
      const { position } = this.owner;
      let nearest = Infinity;
      for (const route of this.#routes) {
        route.forEach((point, i) => {
          const next = (i + 1) % route.length;
          const { distance, isOnIt } = nearestOnWay(position, point, route[next]);
          if (distance >= nearest) return;
          nearest = distance;
          this.#route = route;
          this.#index = isOnIt ? next : i;
        });
      }
    }
    this.#index -= 1;
  }

  /** To the next point of its route, or to the beginning of another one. */
  #goOnTo(state, options) {
    this.#index += 1;
    const point = this.#route?.[this.#index];
    if (point) {
      this.addPoint(point, options);
      return true;
    }
    this.#route = null;
    this.setState(state);
    return false;
  }

  /** 0x3236e0. */
  #roam() {
    const { shape } = this.owner;
    if (shape === SHAPE.own && this.#findHouse()) return;
    if (shape !== SHAPE.house && !this.walks && !this.#goOnTo('roam', { radius: POINT.walks })) return;
    const seen = this.nearestEnemy((one) => !one.death && this.#sees(one));
    if (!seen) return;
    this.target = seen;
    this.setState('fight');
  }

  #sees(one) {
    return Math.hypot(...minus(one.position, this.owner.position)) < SEES.far && Math.abs(this.angleTo(one)) < SEES.angle;
  }

  #findHouse() {
    const { position } = this.owner;
    const house = this.#points('StripeSuckPoint').slice(0, HOUSE.count).findIndex((point, i) => (
      i !== this.#wasThere && Math.hypot(point[0] - position[0], point[2] - position[2]) < HOUSE.near
    ));
    if (house < 0) return false;
    this.#house = house;
    this.#wasThere = house;
    this.target = null;
    this.clear();
    this.setState('decide');
    return true;
  }

  // Near somebody

  /** 0x323970. */
  #fight(dt) {
    const { owner, target } = this;
    if (!target || this.distanceTo(target) > LOST) this.setState('roam');
    else if (owner.state !== STATE.hurt) {
      if (owner.shape === SHAPE.house) this.startAttack('fight', this.#sideOf(target), { delay: AFTER_LYING });
      else if (owner.shape === SHAPE.eva) this.#fightAsEva(dt);
      else if (this.arena.dice.below(5) === 0) this.setState('decide');
      else this.#strike(TECHNIQUE.blows);
    }
  }

  /** With this technique or the next one. */
  #strike(first) {
    this.startAttack('fight', first + (this.arena.dice.next() & 1), { approach: true, face: true, delay: AFTER_LYING });
  }

  /** The house has an arm for each side, and doesn't turn. */
  #sideOf(target) {
    const quarter = Math.floor((this.angleTo(target) + 2 * Math.PI) / (Math.PI / 2) + 0.5) % 4;
    return [0, 2, 3, 1][quarter];
  }

  #fightAsEva(dt) {
    const { owner } = this;
    if (this.#steppedBack) {
      if (owner.state === STATE.idle) this.#steppedBack = false;
    } else if (this.#guard > 0) {
      this.#guard = Math.max(this.#guard - dt, 0);
      owner.guard();
    } else if (!this.#defend()) {
      this.#nextBlow -= dt;
      if (this.#nextBlow <= 0) {
        this.#nextBlow = PERIOD;
        this.#strike(0);
      } else this.faceTarget();
    }
  }

  /** Now and then, when the other strikes: it guards or steps back (0x323ea0). */
  #defend() {
    const { owner, target } = this;
    if (target.state !== STATE.attack || owner.state === STATE.attack) return false;
    const lot = this.arena.dice.below(3);
    if (lot === 1 && this.#canAnswer(GUARDS.angle)) {
      owner.guard();
      this.#guard = GUARDS.steps;
      return true;
    }
    if (lot !== 0 || this.#isGuarding || !this.#canAnswer(STEPS.angle)) return false;
    owner.step(STEPS.back, true);
    this.#steppedBack = true;
    return true;
  }

  get #isGuarding() { return [STATE.guard, STATE.holdGuard].includes(this.owner.state); }

  /** The blow could reach it, and it sees it coming (0x323ff0, 0x324150). */
  #canAnswer(angle) {
    const { target } = this;
    const { near, far } = target.motionRecord();
    const distance = this.distanceTo(target);
    return !(this.owner.chainWindow > 0) && Math.abs(this.angleTo(target)) <= angle && near < distance && distance < near + far;
  }

  /** Nor does it strike at somebody who is too far away by now (0x323c60). */
  updateAttack(dt) {
    super.updateAttack(dt);
    if (this.target && this.distanceTo(this.target) > LOST) this.setState('fight');
  }

  // Its feeler

  /** 0x3242a0. */
  #decide() {
    if (!this.#mayAct) this.setState('roam');
    else if (this.target) this.setState('feeler');
    else this.setState('house');
  }

  /** 0x324370. */
  #reachOut() {
    const { owner, target } = this;
    if (!target || this.distanceTo(target) > LOST) {
      this.stand();
      this.setState('roam');
    } else if (this.stage === 3) {
      if (owner.hasVictim) this.setState('suck');
      else if (owner.state !== STATE.attack) this.setState('fight');
    } else {
      if (this.stage === 0) this.#getNear();
      if (this.stage < 2) {
        if (this.walks) return;
        this.faceTarget();
        this.stage += 1;
      }
      if (this.faces || !owner.attack(TECHNIQUE.feeler)) return;
      owner.putFeelerOut();
      this.stage += 1;
    }
  }

  #getNear() {
    const { near, far } = this.motionOf(TECHNIQUE.feeler);
    const distance = this.distanceTo(this.target);
    if (distance > far) this.followTarget({ radius: far });
    else if (distance < near) this.followTarget({ radius: near });
  }

  /** 0x324640. */
  #takeFeelerIn() {
    this.owner.takeFeelerIn();
    if (this.target && !this.owner.hasVictim) this.target.mindOff = false;
  }

  /** 0x324680. */
  #suck(dt) {
    const { owner, target } = this;
    if (owner.sucks) {
      this.#holdVictim(dt);
      owner.attack(TECHNIQUE.sucks);
      target?.hurt(2);
    } else if (this.stage === 0) {
      if (owner.attack(TECHNIQUE.letsGo)) this.stage = 1;
      else target?.hurt(2);
    } else if (this.stage === 1) {
      if (target && !this.#hasThrown && target.state === STATE.idle && !this.#throwVictim()) return;
      if (owner.state === STATE.attack) return;
      this.#becomes(SHAPE.eva);
      owner.hasVictim = false;
      this.#nextBlow = PERIOD;
      this.#steppedBack = false;
    }
  }

  /**
   * The original has nothing here. If a car that she has thrown hits it now and it runs away, she stays without her mind
   * there for good.
   */
  #letGo() {
    this.owner.hasVictim = false;
    if (this.target) this.target.mindOff = false;
  }

  /** She hangs in front of it, and comes to the right distance. */
  #holdVictim(dt) {
    const { owner, target } = this;
    if (!target) return;
    const way = minus(target.position, owner.position);
    owner.turnToward(SUCKING.turn, joined(turnAlong(way), turnOfYaw(Math.PI)));
    const step = SUCKING.speed * dt;
    const missing = this.motionOf(TECHNIQUE.sucks).far - owner.victimDistance;
    owner.victimDistance += Math.min(Math.max(missing, -step), step);
    const part = owner.victimDistance / (Math.hypot(way[0], way[2]) || 1);
    target.want = [owner.position[0] + way[0] * part, owner.position[1], owner.position[2] + way[2] * part];
  }

  /** False if she can't fly just now. */
  #throwVictim() {
    const { owner, target } = this;
    const push = blowAlong(owner.turn, owner.attackRecord());
    target.push = push;
    target.setTurn(turnAlong([push[0], 0, push[2]]));
    if (!target.hurt(3)) return false;
    target.mindOff = false;
    this.#hasThrown = true;
    return true;
  }

  // At a house

  /** 0x324c20. */
  #faceHouse() {
    const { position } = this.owner;
    const [x, , z] = this.#points('BuildingPoint')[this.#house] ?? position;
    this.faceAngle(Math.atan2(position[0] - x, position[2] - z));
  }

  /** 0x324a70. */
  #suckHouse() {
    const { owner } = this;
    const isDone = owner.state !== STATE.attack;
    if (this.stage === 0) {
      if (this.faces) return;
      owner.attack(TECHNIQUE.feeler);
      this.stage = 1;
    } else if (this.stage === 1 && isDone) {
      owner.attack(TECHNIQUE.sucks);
      owner.suck();
      this.stage = 2;
    } else if (this.stage === 2 && owner.sucks) owner.attack(TECHNIQUE.sucks);
    else if (this.stage === 2) {
      this.stage = owner.attack(TECHNIQUE.letsGo) ? 4 : 3;
      this.stopFacing();
    } else if (this.stage === 3 && owner.attack(TECHNIQUE.letsGo)) this.stage = 4;
    else if (this.stage === 4 && isDone) this.#becomes(SHAPE.house);
    this.#faceHouse();
  }

  // Another shape

  /** 0x324cd0. Struck in the meantime it stays what it is, but waits for the last cloud all the same. */
  #change() {
    const { owner } = this;
    if (owner.shape === SHAPE.own && owner.state === STATE.hurt) return;
    owner.changeShape(this.#wanted);
    this.#cloud = owner.makeCloud();
    this.changesStance = this.#wanted !== SHAPE.house;
    if (this.#wanted === SHAPE.own) owner.hurt(2);
  }

  /** 0x324dd0. */
  #waitForCloud() {
    if (this.#cloud?.player?.current) return;
    this.#cloud = null;
    this.#nextBlow = 0;
    this.toIdle();
  }

  // Away from her

  /** 0x324e70. */
  #runOff() {
    this.stand();
    this.#findRoute();
  }

  /** 0x324f40. */
  #flee() {
    const { target } = this;
    if (!target) this.setState('roam');
    else if (this.distanceTo(target) > FLEES.far) {
      this.clear();
      this.setState('roam');
    } else if (!this.walks) this.#goOnTo('flee', { radius: POINT.runs, run: true });
  }
}
