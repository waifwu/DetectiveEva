// The mind of the bacillus in fight 13, number 112 (0x32b0a0, vtable 0x486f80). It hops from here to there, or walks in
// circles close to Eva 01, leaps at her from walls and from the ground, and sits on her once it has struck her. When
// she comes near enough, the scene begins in which she lifts her foot over it. Addresses are the original's, SLPM_665.74.

import { HIT, pierce } from '../../../formats/hits.mjs';
import { AIR_STATE } from '../body.mjs';
import { ANSWER } from '../cast/eva01-bacillus.mjs';
import { STATE } from '../states.mjs';
import { joined, turnAlong, turned, turnOfYaw } from '../turns.mjs';
import { ComputerMind } from './computer.mjs';

const EVA = 5; // the type
const EVA01 = 101;
const BODY = 1001; // the node of hers on which it sits
const SCENERY = [103, 336]; // nobody ever bumps into these
const DEGREE = Math.PI / 180;

const AHEAD = 40 * DEGREE;
const TOP = { height: 420, push: -60 };
const UNDER_FOOT = 100; // cm from her
const CIRCLES = { steps: 120, sees: 500, chases: 180, back: 160 * DEGREE, turn: 0.1 };
const HOPS = { turn: 24 * DEGREE, least: 60 }; // back, if it has come no farther than that
const FORCE = { on: [17, 30], leaves: [50, 30], leap: [9, 13] }; // N s, along the ground and up
const LEAP_UP = 18;
const NEAR_THINGS = 250; // up and down count here, but not for which one is the nearest
const FAR_IN = 1000; // z
const SITS = { waits: 120, flies: 120, arrives: 15, halts: 5, there: 25 };

/** The scene (0x32d010, 0x32d540). */
const PLACES = { mine: [133.6, 2, -730], hers: [198, 0, -716], back: [-0.8, 0, 0.6] };
const SCENE = { before: 30, answers: 120, camera: 78, blinks: 180, hides: 108 };
const REST_AFTER = 60;
const STAGE = { begins: 0, comes: 1, waits: 2, showsHer: 3, stamped: 4, slips: 5 };

const PART = 2 ** -32;
const minus = (a, b) => a.map((part, i) => part - b[i]);
const flat = ([x, , z]) => Math.hypot(x, z);
const unit = (v) => {
  const length = Math.hypot(...v) || 1;
  return v.map((part) => part / length);
};

export class BacillusMind extends ComputerMind {
  /** The scene with her foot goes on (+0x2a1). */
  isUnderFoot = false;
  /** She may choose a button now (+0x2a8). */
  asks = false;
  /** Her foot may come down (+0x32d). */
  isAimedAt = false;

  // Steps that are left, or steps since then below 0
  #timer = 0; // of the state that it is in (+0x324)
  #decision = 0; // +0x264
  #circle = CIRCLES.steps; // +0x268
  #chase = 0; // +0x274
  #untilCaught = 0; // +0x280
  #rest = 0; // +0x284
  #untilCircles = 0; // +0x288
  #still = 0; // +0x294
  #untilCaughtAgain = 0; // +0x298
  #ghost = 0; // others go through it (+0x29c)

  #goesRound = false; // it has begun to since its last leap (+0x31c is 0)
  #turned = 0; // radians in this circle (+0x26c)
  #rate = 0; // degrees in a step (+0x270)
  #distance = 0; // to her, over the ground
  #sees = false;
  #hops = 0;
  #lastPlace = [0, 0, 0]; // of a hop
  #stage = STAGE.begins;
  #entered = 0; // +0x328
  #hasLanded = false; // on her (+0x2a0)
  #hidden = [];

  constructor(owner) {
    super(owner);
    Object.assign(this.states, {
      circle: { update: (dt) => this.#goInCircles(dt) },
      hop: { enter: () => this.#startHopping(), update: (dt) => this.#hopOn(dt) },
      leap: { enter: () => this.#getReady(), update: () => this.#leapAtHer() },
      stuck: { enter: () => { this.#rest = this.arena.cmn(0x228); }, update: (dt) => this.#stick(dt) },
      underFoot: { enter: () => this.#enterScene(), update: (dt) => this.#play(dt) },
      struck: { enter: () => this.#hasStruck(), update: (dt) => this.#waitForHer(dt) },
      jumpOn: { enter: () => this.#jumpOn(), update: (dt) => this.#fly(dt) },
      sit: { update: (dt) => this.#sit(dt) },
    });
  }

  /** 0x32b880. */
  start() {
    super.start();
    this.target = this.others(({ type, n }) => type === EVA && n === EVA01)[0] ?? null;
    this.#decision = this.arena.cmn(0x20c);
    this.setState('hop');
  }

  // Its step (0x32be00)

  think(dt) {
    if (!(this.owner.hp > 0) || !this.target) return;
    this.#look(dt);
    super.think(dt);
  }

  /** 0x32b980. */
  #look(dt) {
    const { owner, target, state } = this;
    this.#sees = Math.abs(this.angleTo(target)) < AHEAD;
    this.#distance = this.distanceTo(target);
    this.#untilCaught -= dt;
    this.#still -= dt;
    this.#untilCaughtAgain -= dt;
    this.#untilCircles -= dt;
    if (!this.isUnderFoot && state !== 'jumpOn' && state !== 'sit') {
      this.#ghost -= dt;
      if (this.#ghost <= 0) owner.collides.move = true;
    }
    // The original asks for both. If she can be caught in the step after a blow, the blow then ends the scene as it begins,
    // and she stays hidden and hollow for ever (0x32b980).
    if (owner.hasHit && state !== 'struck') this.setState('struck');
    else if (this.#canBeCaught()) {
      owner.showTrail(false);
      this.setState('underFoot');
      this.isUnderFoot = true;
    }
    if (owner.position[1] > TOP.height) owner.body.push([0, TOP.push, 0]);
  }

  #canBeCaught() {
    const { owner, target, state } = this;
    return owner.air === AIR_STATE.ground && this.#distance < UNDER_FOOT
      && !['sit', 'underFoot', 'struck', 'jumpOn'].includes(state) && [STATE.idle, STATE.walk].includes(target.state)
      && this.#untilCaught < 0 && this.#untilCaughtAgain < 0;
  }

  // Around in circles, close to her (0x32be70)

  #goInCircles(dt) {
    const { owner } = this;
    if (this.#still > 0) return;
    if (this.#distance > this.arena.cmn(0x220)) {
      this.stand();
      this.setState('hop');
      return;
    }
    if (this.#sees && this.#distance < CIRCLES.sees) this.#chase = CIRCLES.chases;
    if (!this.walks) {
      if (owner.air === AIR_STATE.ground) {
        this.#goesRound = true;
        owner.setTurn(joined(owner.turn, turnOfYaw(this.#turnOfCircle())));
        owner.walk(0, 1);
      }
      if (this.#goesRound && (this.#circle -= dt) <= 0) this.#newCircle();
    }
    if (this.#chase > 0) this.#chase -= dt;
  }

  /** So many radians in this step (0x32c2a0). It turns the other way for half of a circle, or goes after her. */
  #turnOfCircle() {
    let step = this.#rate * DEGREE;
    if (this.#chase <= 0) {
      this.#turned += step;
      return Math.cos(this.#turned) < 0 ? -step : step;
    }
    const angle = this.angleTo(this.target);
    if (Math.abs(angle) < CIRCLES.back) {
      step = -angle * CIRCLES.turn;
      this.#turned = -(this.#turned + step);
    } else this.#chase = 0;
    return step;
  }

  /** 0x32c3c0. */
  #newCircle() {
    const most = this.arena.cmn(0x210);
    this.#circle = CIRCLES.steps;
    this.#turned = 0;
    const [less, more] = [this.arena.draw(), this.arena.draw()];
    this.#rate = most * (more + 0.5) * PART - most * (less + 0.5) * PART;
  }

  // From place to place

  #startHopping() {
    this.#decision = this.arena.cmn(0x20c);
    this.#hops = 0;
  }

  /** 0x32c5b0. */
  #hopOn(dt) {
    const { owner, arena } = this;
    if (this.#still > 0) return;
    if (owner.air === AIR_STATE.ground) {
      owner.leaps = false;
      if (owner.sticks) {
        this.#decision = arena.cmn(0x20c);
        this.setState('stuck');
        return;
      }
    }
    this.#decision -= dt;
    if (this.#decision <= 0) {
      const wants = (arena.draw() & 1) === 1;
      this.#decision = arena.cmn(0x20c);
      if (wants && this.#distance <= arena.cmn(0x208)) {
        owner.willStick = false;
        this.setState('leap');
        return;
      }
    }
    if (this.#distance < arena.cmn(0x204) && this.#untilCircles <= 0) {
      owner.willStick = false;
      owner.sticks = false;
      this.stand();
      this.setState('circle');
      return;
    }
    if (owner.air !== AIR_STATE.ground) return;
    const way = this.#awayFromThings();
    if (way) {
      owner.willStick = true;
      this.#hop(FORCE.leaves, way);
    } else this.#hop(FORCE.on);
  }

  /** A way by chance that doesn't lead through one of the things around it, for each of them, the nearest first. */
  #awayFromThings() {
    const { owner, arena, target } = this;
    arena.draw(); // whether to look at fighters too, but then it looks at the things only
    const things = arena.objects
      .filter((one) => one !== owner && one !== target && !one.away && Math.hypot(...minus(one.position, owner.position)) < NEAR_THINGS)
      .sort((a, b) => this.distanceTo(a) - this.distanceTo(b));
    for (const thing of things) {
      const x = arena.draw() * PART * 10 - 5;
      const z = arena.draw() * PART * 20 - (owner.position[2] < FAR_IN ? 7 : 12);
      const way = unit([x, 0, z]);
      if (!pierce(thing.files.hits?.data, owner.position, way, HIT.cameraWall, thing.frames)) return way;
    }
    return null;
  }

  /** Backwards along `way`, else forwards. Not twice from the same place in the same direction (0x32ccd0). */
  #hop([along, up], way = turned(this.owner.turn, [0, 0, 1])) {
    const { owner } = this;
    if (owner.air !== AIR_STATE.ground) return;
    const { position, body } = owner;
    const strength = Math.hypot(...minus(this.#lastPlace, position)) < HOPS.least ? along : -along;
    this.#lastPlace = [...position];
    body.force[1] = 0;
    body.push([way[0] * strength, up, way[2] * strength]);
    const turn = this.arena.draw() % 10 < 6 ? -HOPS.turn : HOPS.turn;
    owner.setAir(AIR_STATE.falling);
    owner.setTurn(joined(owner.turn, turnOfYaw(turn)));
    this.#hops += 1;
  }

  /** After some small hops on the spot (0x32c0b0). */
  #getReady() {
    this.stand();
    this.#goesRound = false;
    this.#hops = 0;
  }

  /** 0x32c160. */
  #leapAtHer() {
    const { owner, target, arena } = this;
    if (this.#hops <= arena.cmn(0x224)) {
      this.#hop(FORCE.leap);
      return;
    }
    owner.setTurn(turnAlong(unit(minus(target.position, owner.position))));
    const way = turned(owner.turn, [0, 0, 1]);
    const strength = arena.cmn(0x21c);
    owner.body.push([way[0] * strength, LEAP_UP, way[2] * strength]);
    owner.setAir(AIR_STATE.falling);
    owner.leaps = true;
    this.setState('hop');
  }

  /** It has come down along a wall, and rests there. */
  #stick(dt) {
    this.#rest -= dt;
    if (this.#rest > 0) return;
    this.#untilCircles = this.arena.cmn(0x22c);
    this.setState('hop');
    this.owner.sticks = false;
  }

  // On her

  #hasStruck() {
    this.owner.hasHit = false;
    this.#rest = SITS.waits;
  }

  #waitForHer(dt) {
    this.#rest -= dt;
    if (this.#rest <= 0) this.setState('jumpOn');
  }

  get #seat() { return this.target.nodePosition([0, 0, 0], BODY); }

  /** 0x32d8e0. */
  #jumpOn() {
    const { owner, target } = this;
    const way = minus(this.#seat, owner.position);
    const strength = Math.hypot(...way) / 15;
    const [x, , z] = unit(way);
    owner.body.push([x * strength, 30, z * strength]);
    owner.setAir(AIR_STATE.falling);
    this.#timer = SITS.flies;
    target.isSatOn = false;
    owner.collides.move = false;
  }

  /** Above her it drops (0x32da60). */
  #fly(dt) {
    const { owner } = this;
    const way = minus(this.#seat, owner.position);
    this.#timer -= dt;
    if (flat(way) >= SITS.arrives && this.#timer >= 0) return;
    owner.body.velocity.fill(0);
    owner.body.push(way.map((part) => part / 20));
    owner.setAir(AIR_STATE.falling);
    this.setState('sit');
  }

  /** Until she has shaken it off (0x32dcc0). */
  #sit(dt) {
    const { owner, target } = this;
    const seat = this.#seat;
    const way = minus(seat, owner.position);
    this.#timer -= dt;
    if (flat(way) < SITS.halts && !this.#hasLanded) [owner.body.velocity[0], owner.body.velocity[2]] = [0, 0];
    if (owner.air === AIR_STATE.ground || Math.hypot(...way) < SITS.there || this.#timer <= 0) {
      this.#hasLanded = true;
      owner.setAir(AIR_STATE.hovering);
    }
    if (this.#hasLanded) {
      owner.setPosition(seat);
      target.isSatOn = true;
      owner.vanished = true;
    }
    if (target.answer !== ANSWER.none) return;
    owner.collides.move = true;
    owner.sticks = false;
    owner.willStick = false;
    this.#hasLanded = false;
    const { turn } = target;
    const [x, , z] = turned(turn, [0, 0, -1]);
    target.isSatOn = false;
    owner.jumpOff(seat, unit([x, 0, z]));
    owner.setTurn(turn);
    owner.vanished = false;
    this.setState('hop');
  }

  // Under her foot

  /** Both are put to their places, all others are hidden, and the camera has its own (0x32d010). */
  #enterScene() {
    const { owner, target, arena } = this;
    this.stand();
    arena.camera?.duel();
    owner.setAir(AIR_STATE.ground);
    for (const { body } of [owner, target]) {
      body.velocity.fill(0);
      body.moved.fill(0);
    }
    owner.body.force.fill(0);
    owner.setPosition(PLACES.mine);
    target.setPosition(PLACES.hers);
    owner.setTurn(turnAlong(PLACES.back));
    target.setTurn([0, 0, 0, 1]);
    owner.squirm();
    owner.collides.move = false;
    target.collides.move = false;
    this.#timer = arena.cmn(0x1f4);
    this.asks = false;
    this.isAimedAt = false;
    this.#still = 0;
    this.#hidden = [...arena.present, ...arena.objects].filter((one) => one !== owner && one !== target);
    for (const one of this.#hidden) {
      one.vanished = true;
      one.collides.move = false;
    }
    target.vanished = true;
  }

  /** 0x32d540. */
  #play(dt) {
    const { target, owner, arena } = this;
    this.#timer -= dt;
    target.setPosition(PLACES.hers);
    switch (this.#stage) {
      case STAGE.begins:
        if (this.#timer > 0) return;
        this.#entered = 0;
        this.#stage = STAGE.comes;
        break;
      case STAGE.comes:
        this.#entered += dt;
        if (this.#entered < SCENE.before) return;
        this.asks = true;
        this.#stage = STAGE.waits;
        this.#timer = SCENE.answers;
        target.vanished = false;
        break;
      case STAGE.waits:
        if (target.answer !== ANSWER.right && target.answer !== ANSWER.wrong) return;
        this.#timer = SCENE.camera;
        this.#stage = STAGE.showsHer;
        break;
      case STAGE.showsHer:
        if (this.#timer > 0) arena.camera?.duelBack();
        else if (target.answer === ANSWER.wrong) {
          this.#stage = STAGE.slips;
          owner.slipOff();
          this.#untilCaught = SCENE.blinks;
          this.#timer = arena.cmn(0x214);
          this.#still = 0;
        } else if (target.answer === ANSWER.right) {
          this.#ghost = SCENE.hides;
          this.isAimedAt = true;
          this.#stage = STAGE.stamped;
        }
        break;
      case STAGE.slips:
        if (this.#timer < 0) this.#endScene();
        break;
      default: // until she has struck it
    }
  }

  /** Any blow of hers, also outside the scene (0x32df70). */
  onHitTaken({ attacker }) {
    if (attacker.n === EVA01) this.#endScene();
  }

  /** 0x32dfa0. */
  #endScene() {
    const { owner, target, arena } = this;
    this.isUnderFoot = false;
    this.#stage = STAGE.begins;
    for (const one of this.#hidden) {
      one.vanished = false;
      if (!SCENERY.includes(one.n)) one.collides.move = true;
    }
    this.#hidden = [];
    if (owner.hp > 0) {
      owner.forceIdle();
      owner.showTrail(true);
      arena.camera?.rail(target, { frames: 0 });
    }
    target.collides.move = true;
    this.#untilCaught = REST_AFTER;
    this.#untilCircles = 0;
    this.#rest = 0;
    this.#chase = 0;
    this.isAimedAt = false;
    this.#untilCaughtAgain = arena.cmn(0x17c);
    this.#still = 0;
    owner.sticks = false;
    const way = arena.draw() * PART > 0.5 ? 50 : -50;
    this.#turned = (this.#turned + 0.1) * way * (arena.draw() * PART);
    this.setState('hop');
  }
}
