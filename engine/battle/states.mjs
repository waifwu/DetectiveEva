// What a fighter is doing: 18 states, who may interrupt whom, and the way from a request to the clip that runs
// (0x2e00a0 to 0x2e1690). A state is only a number and a slot for a clip. Requests ask for the next one, and
// `commit` turns to it once a step. Addresses are the original's, SLPM_665.74.

import { DEFAULT_ATTACK, DEFAULT_MOTION } from '../../formats/parameters.mjs';
import { mixTurns } from '../matrix.mjs';
import { AIR_STATE, Bodied, isOfFights } from './body.mjs';
import { cut } from './clock.mjs';
import { angleBetween, turned, turnOfYaw } from './turns.mjs';

export const STATE = {
  idle: 1,
  hold: 2,
  walk: 3,
  holdWalk: 4,
  step: 5,
  cower: 6,
  jump: 7,
  holdJump: 8,
  guard: 9,
  holdGuard: 10,
  ride: 11, // a move of the one who wrestles, or a throw
  grab: 12,
  attack: 13,
  down: 14,
  getUp: 15,
  hurt: 16,
  dying: 17,
  script: 18,
};

/** Slots with a meaning of their own. The number is that of the clip's file, unless a class maps it. */
export const SLOT = {
  cower: 5,
  guard: 6,
  thrown: 42,
  lies: 43,
  getUp: 44,
  dying: 45,
  part: 47, // and on, hurt at a part
  airAttack: 55, // and on
  attack: 60, // and on
  holdGuard: 85,
  holdJump: 86,
  holdJumpLow: 87,
  throwIt: 88,
  wrestle: 102,
  pushAway: 105,
  shakenOff: 106,
  struckInHold: 107,
  ridden: 108,
  riddenLies: 109,
  riddenGetUp: 110,
  ride: 115, // and on
};

export const HOLD = { lifted: 1, wrestling: 2, pulled: 3 };
export const GAIT = { walk: 0, run: 1, weakWalk: 2, weakRun: 3 };

const WALK = [10, 15, 30, 35]; // by gait, plus the direction
const LESSER_GAIT = [null, 0, 0, 1];
const STEPS = { short: 20, long: 25 };
const HOLD_WALK = { normal: 90, weak: 95 };
const JUMP = [[50, 51], [51, 50], [52, 50]]; // by kind
const HURT = [null, [40, 41, 42], [41, 42, 40], [42, 41, 40]]; // by size
const GRAB = [null, 80, 100, 80]; // by what it wants to do
const HOLDING = [null, 82, 102, 82];
const LET_GO = [null, 81, 101, 81];
const STRUCK_IN_HOLD = 4; // a size
const LARGE = 3;

const IN_THE_AIR = 100; // added to the number of the technique
const RIDING = 200;
const KEEP_POSE = 121; // as the next slot: the clip runs once and its last pose stays

const BLEND = 6;
const JUST_UP = 30; // steps in which nobody can grab it
const HOLDS = new Set([STATE.hold, STATE.holdWalk, STATE.holdJump, STATE.holdGuard, STATE.ride, STATE.grab]);
const CARD = { near: 50, along: 400, up: 500 }; // N s for one who is struck off
const NONE = -1;

const states = (...numbers) => new Set(numbers);
const allBut = (...numbers) => new Set(Array.from({ length: 19 }, (_, i) => i).filter((i) => !numbers.includes(i)));

/** From which states each request is granted (0x4501c0). */
const ALLOWED = {
  [STATE.idle]: states(0, 3, 4, 6, 9),
  [STATE.hold]: states(0, 1, 2, 3, 4, 10, 12),
  [STATE.walk]: states(0, 1, 3, 6, 9),
  [STATE.holdWalk]: states(0, 2, 3, 4, 6, 9, 10),
  [STATE.step]: states(0, 1, 3, 6, 9),
  [STATE.cower]: states(0, 1, 3, 6),
  [STATE.jump]: states(0, 1, 3),
  [STATE.holdJump]: states(0, 2, 4),
  [STATE.guard]: states(0, 1, 3, 6, 9),
  [STATE.holdGuard]: states(0, 2, 10),
  [STATE.ride]: states(0, 2, 4),
  [STATE.grab]: states(0, 1, 3, 6, 9),
  [STATE.attack]: states(0, 1, 3, 6, 7, 9),
  [STATE.down]: allBut(15, 17, 18),
  [STATE.getUp]: states(0, 14),
  [STATE.hurt]: allBut(17, 18),
  [STATE.dying]: allBut(17, 18),
  [STATE.script]: allBut(),
};

/** In these a fighter goes where the stick points (0x478390). */
const FREE = states(0, 1, 3, 4, 9, 10, 18);

/**
 * A body with states. `Fighter` adds what it does with others. Directions of walking and steps: 0 forward (-z),
 * 1 left, 2 right, 3 back. Requests give true if they are granted.
 */
export class Acting extends Bodied {
  state = 0;
  slot = 0;
  nextState = 0;
  nextSlot = 0;
  thenState = 0; // what follows when the clip is over
  thenSlot = 0;
  stance = 0; // 0 normal, 1 and 2 hurt, 3 special
  scriptHold = false; // hangs on the place: the states rest
  ridden = false;
  technique = NONE; // the attack that was asked for
  #motion = null; // its lines in the table of attacks
  #attack = null;

  held = null;
  holdType = 0;
  rideAction = 0;

  clipSpeed = 1; // of every clip that a state starts
  lastTime = NONE; // of the clip at the last commit
  fallSpeed = 0;
  push = [0, 0, 0];

  chainWait = NONE; // steps until an attack is cut off
  chainWindow = NONE; // steps in which its button counts
  noGrab = 0;

  faceTo = [0, 0, 0, 1];
  turnSpeed = 0;
  turning = 0; // 1 once, 2 until it is there
  turnFirst = false; // too far to turn: the feet stand still

  // Asking

  /** A stronger request can take the place of one that waits (0x2e1600). */
  canRequest(state) {
    return this.nextState < state && ALLOWED[state].has(this.state);
  }

  get isFree() { return FREE.has(this.state); }

  get idleSlot() { return this.stance + 1; }

  /** Asks for a clip that runs until something else is asked for. */
  #loop(state, slot) {
    return this.#ask(state, slot, 0, 0);
  }

  /** Asks for a clip that runs once, by itself then idle. */
  #once(state, slot, thenState = STATE.idle, thenSlot = this.idleSlot) {
    return this.#ask(state, slot, thenState, thenSlot);
  }

  #ask(state, slot, thenState, thenSlot) {
    Object.assign(this, { nextState: state, nextSlot: slot, thenState, thenSlot });
    return true;
  }

  /** For classes with clips of their own: asks for one that may be missing. It `loops`, or idle comes after it. */
  request(state, slot, { loops = false } = {}) {
    if (!this.canRequest(state) || !this.hasClip(slot)) return false;
    return loops ? this.#loop(state, slot) : this.#once(state, slot);
  }

  idle() { return this.canRequest(STATE.idle) && this.forceIdle(); }

  forceIdle() { return this.#loop(STATE.idle, this.idleSlot); }

  /** 0x2e04c0. */
  walk(direction, gait) {
    if (!this.canRequest(STATE.walk)) return false;
    for (let kind = gait; kind !== null; kind = LESSER_GAIT[kind]) {
      if (this.hasClip(WALK[kind] + direction)) return this.#loop(STATE.walk, WALK[kind] + direction);
    }
    return false;
  }

  /** 0x2e05c0. */
  step(direction, long) {
    if (!this.canRequest(STATE.step)) return false;
    const slot = [long ? STEPS.long : STEPS.short, STEPS.short].map((first) => first + direction).find((one) => this.hasClip(one));
    return slot !== undefined && this.#once(STATE.step, slot);
  }

  /** 0x2e0ad0. */
  cower() { return this.request(STATE.cower, SLOT.cower, { loops: true }); }

  /** Kinds: 0 normal, 1 high, 2 weak. The clip pushes off with `push` (0x2e0b40). */
  jump(kind) {
    if (!this.canRequest(STATE.jump) || this.air === AIR_STATE.falling) return false;
    const slot = JUMP[kind].find((one) => this.hasClip(one));
    return slot !== undefined && this.#once(STATE.jump, slot);
  }

  /** 0x2e1050. */
  holdJump(kind) {
    if (this.holdType !== HOLD.lifted || !this.canRequest(STATE.holdJump) || this.air === AIR_STATE.falling) return false;
    const slot = kind === 2 && this.hasClip(SLOT.holdJumpLow) ? SLOT.holdJumpLow : SLOT.holdJump;
    return this.hasClip(slot) && this.#once(STATE.holdJump, slot, STATE.hold, HOLDING[HOLD.lifted]);
  }

  /** 0x2e0c20. */
  guard() { return this.request(STATE.guard, SLOT.guard, { loops: true }); }

  /** 0x2e1140. */
  holdGuard() {
    return this.holdType === HOLD.lifted && this.request(STATE.holdGuard, SLOT.holdGuard, { loops: true });
  }

  /** A move of the one who wrestles: `action` 3 pushes the other away, 1 and 2 are attacks (0x2e11c0). */
  rideAttack(action, n = 0) {
    if (this.holdType !== HOLD.wrestling) return false;
    if (!this.request(STATE.ride, action === 3 ? SLOT.pushAway : SLOT.ride + n)) return false;
    this.rideAction = action;
    this.technique = RIDING + n;
    return true;
  }

  /** The clip lets go of the thing it holds (0x2e0fc0). */
  throwHeld() { return this.holdType === HOLD.lifted && this.request(STATE.ride, SLOT.throwIt); }

  /** 0x2e0c90. */
  grab(type) {
    if (!this.request(STATE.grab, GRAB[type])) return false;
    this.holdType = type;
    return true;
  }

  /** 0x2e06a0. */
  attack(n) { return this.canRequest(STATE.attack) && this.forceAttack(n); }

  /** 0x2e06f0. */
  forceAttack(n) {
    const jumping = this.state === STATE.jump || this.state === STATE.holdJump;
    if (jumping && this.air !== AIR_STATE.falling) return false;
    const slot = (jumping ? SLOT.airAttack : SLOT.attack) + n;
    if (!this.hasClip(slot)) return false;
    this.technique = jumping ? IN_THE_AIR + n : n;
    return this.#once(STATE.attack, slot);
  }

  /** 0x2e0960. */
  getUp() {
    if (!this.canRequest(STATE.getUp)) return false;
    const slot = this.slot === SLOT.riddenLies ? SLOT.riddenGetUp : SLOT.getUp;
    return this.hasClip(slot) ? this.#once(STATE.getUp, slot) : this.forceIdle();
  }

  /** 1 small, 2 middle, 3 large, 4 by the partner while they wrestle. Gives the size that it gets, or 0 (0x2e07b0). */
  hurt(size) {
    if (!this.canRequest(STATE.hurt)) return 0;
    if (size === STRUCK_IN_HOLD) {
      this.#once(STATE.hurt, SLOT.struckInHold);
      return size;
    }
    const slot = HURT[size].find((one) => this.hasClip(one));
    if (slot === undefined) return 0;
    if (slot === SLOT.thrown) this.#once(STATE.hurt, slot, STATE.down, SLOT.lies);
    else this.#once(STATE.hurt, slot);
    return slot - HURT[1][0] + 1;
  }

  /** 0x2e08d0. */
  hurtPart(n) { return this.request(STATE.hurt, SLOT.part + n); }

  /** 0 it lies already or can't, 1 it falls, 2 it has no clip for that (0x2e0a10). */
  dying() {
    if (!this.canRequest(STATE.dying)) return 0;
    if ([SLOT.thrown, SLOT.lies, SLOT.ridden, SLOT.riddenLies].includes(this.slot)) return 0;
    if (this.hasClip(SLOT.dying)) {
      this.#ask(STATE.dying, SLOT.dying, 0, KEEP_POSE);
      return 1;
    }
    this.#loop(STATE.dying, this.idleSlot);
    return 2;
  }

  /** `force`: whatever it is doing (0x2e0d30). */
  hold(force = false) {
    return this.canRequest(force ? STATE.hurt : STATE.hold) && this.#loop(STATE.hold, HOLDING[this.holdType] ?? 0);
  }

  /** 0x2e0db0. */
  endHold() {
    const waits = this.nextState === STATE.hold && this.nextSlot === SLOT.wrestle;
    return (this.canRequest(STATE.hold) || waits) && this.#stopHolding();
  }

  #stopHolding() {
    const slot = LET_GO[this.holdType] ?? 0;
    return this.hasClip(slot) ? this.#once(STATE.hold, slot) : this.forceIdle();
  }

  /** 0x2e0ea0. */
  holdWalk(direction, gait) {
    if (this.holdType !== HOLD.lifted && this.holdType !== HOLD.pulled) return false;
    if (!this.canRequest(STATE.holdWalk)) return false;
    const kinds = gait >= GAIT.weakWalk ? [HOLD_WALK.weak, HOLD_WALK.normal] : [HOLD_WALK.normal];
    const slot = kinds.map((first) => first + direction).find((one) => this.hasClip(one));
    return slot !== undefined && this.#loop(STATE.holdWalk, slot);
  }

  /** 0x2e1460. */
  shakenOff() {
    if (this.holdType !== HOLD.wrestling || !this.canRequest(STATE.ride)) return false;
    return this.hasClip(SLOT.shakenOff) ? this.#once(STATE.hurt, SLOT.shakenOff) : this.#stopHolding();
  }

  /** At once, in time with the clip of the partner (0x2e1290). */
  beRidden() {
    const partner = this.partner?.player;
    if (!partner?.running) return false;
    this.thenSlot = SLOT.ridden;
    this.leaveState(this.state, STATE.hurt);
    this.newClip(this.slot, SLOT.ridden);
    Object.assign(this, { state: STATE.hurt, slot: SLOT.ridden, nextState: 0, nextSlot: 0, lastTime: NONE });
    const speed = partner.pace;
    const start = partner.time + speed;
    this.player.clear();
    this.player.add({ slot: this.slot, speed, start: Math.max(start, 0), blend: Math.max(-start, 0), restart: 0 });
    this.player.time = -1;
    Object.assign(this, { thenState: STATE.down, thenSlot: SLOT.riddenLies });
    return true;
  }

  /** A clip of a script, at once, whatever happens (0x2e1550). Times in frames, `loops` -1 is for ever. */
  playScript(clip) {
    this.leaveState(this.state, STATE.script);
    this.newClip(this.slot, clip.slot);
    Object.assign(this, { state: STATE.script, slot: 0, nextState: 0, nextSlot: 0, lastTime: NONE });
    this.player.add(clip);
    Object.assign(this, { thenState: STATE.idle, thenSlot: this.idleSlot });
  }

  /** While it hangs on the place the states rest (0x2e03c0). */
  setScriptHold(on) {
    if (on === this.scriptHold) return;
    this.scriptHold = on;
    if (on) this.player?.clear();
    else this.player?.add({ slot: this.slot, loops: -1 });
  }

  /** 0x2e0340. */
  setStance(stance) {
    if (stance === this.stance) return;
    this.stance = stance;
    if (this.state === STATE.idle && this.nextState <= STATE.idle) this.forceIdle();
    if (this.thenSlot >= 1 && this.thenSlot <= 3) this.thenSlot = this.idleSlot;
  }

  /** The next clip won't follow (0x2e1690). */
  clearThen() {
    this.thenState = 0;
    this.thenSlot = 0;
  }

  // Turning to what has been asked for

  /** 0x2e00a0. */
  commit() {
    if (this.chainWait === 0 && this.state === STATE.attack && this.nextState < STATE.hold) {
      this.forceIdle();
      this.chainWait = NONE;
      this.chainWindow = NONE;
    }
    if (this.scriptHold) return;
    if (!this.player.current && this.thenSlot !== 0) {
      this.nextState = this.thenState;
      this.nextSlot = this.thenSlot;
      this.clearThen();
    }
    if (this.nextState !== 0) this.#change();
    this.#setPace();
  }

  #change() {
    if (this.nextState !== this.state) {
      this.leaveState(this.state, this.nextState);
      this.state = this.nextState;
    }
    if (this.nextSlot !== this.slot) this.#start(this.nextSlot);
    this.nextState = 0;
    this.nextSlot = 0;
  }

  #start(slot) {
    const loops = this.thenSlot === 0 ? -1 : 0;
    if (this.thenSlot === KEEP_POSE) this.thenSlot = 0;
    const blend = this.slot === SLOT.thrown && slot === SLOT.lies ? 0 : BLEND; // 0x2e1650
    this.player.clear();
    this.player.add({ slot, speed: this.clipSpeed, blend, loops, restart: 0 });
    this.newClip(this.slot, slot);
    this.lastTime = NONE;
    this.slot = slot;
  }

  /** In a flight the clip keeps up with it. Else a clip takes a new speed only when it begins again. */
  #setPace() {
    const { player } = this;
    if (this.fallPhase !== 0) {
      player.pace = this.fallSpeed;
      this.lastTime = Infinity;
      return;
    }
    const { time } = player;
    if (this.lastTime >= 0 && time < this.lastTime) player.pace = this.clipSpeed;
    this.lastTime = time;
  }

  /** One clip takes the place of another (0x2dfb00). */
  newClip(old, slot) {
    if (!isOfFights(this.set)) return;
    this.selectAttack(slot, 0);
    if (old === SLOT.ridden) this.ridden = false;
    if (slot === SLOT.ridden) this.ridden = true;
  }

  /** From now on it strikes with attack `id` of that slot (0x2fb400). */
  selectAttack(slot, id) {
    const motions = this.world.attacksOf(this.n);
    if (!motions) return;
    this.#motion = motions.get(this.fileOf(slot)) ?? null;
    this.#attack = this.#motion?.attacks.get(id) ?? null;
  }

  /** `{ power, force, blow, ... }` of the running attack (vt 0x30). */
  attackRecord() { return this.#attack ?? DEFAULT_ATTACK; }

  /** `{ near, far, attacks, ... }` of the running clip (vt 0x2c). */
  motionRecord() { return this.#motion ?? DEFAULT_MOTION; }

  /** With whom it wrestles. */
  get partner() { return this.holdType === HOLD.wrestling ? this.holder ?? this.held : null; }

  /** Before `state` changes (0x2df6a0). */
  leaveState(old, next) {
    const { partner } = this;
    if (old === STATE.getUp) this.noGrab = JUST_UP;
    if (old === STATE.grab) {
      this.grabbing = false;
      if (next !== STATE.hold) this.holdType = 0;
    }
    if (next === STATE.grab) this.grabbing = true;
    const struck = next === STATE.hurt || next === STATE.dying;
    const breaks = struck && partner !== null && this.#breakFrom(partner);
    if (next === STATE.ride && partner) this.#pullUp(partner);
    if (breaks || (HOLDS.has(old) && !HOLDS.has(next))) this.release();
  }

  /** Something struck it while it wrestled. True if it only has to let go. */
  #breakFrom(partner) {
    if (partner.slot === SLOT.ridden) {
      this.#throwOff(partner);
    } else if (this.thenSlot !== SLOT.ridden) {
      if (!partner.held) return true;
      partner.letGoOf({ ends: true });
    }
    return false;
  }

  /** The one below comes free, or flies on if it is up in the air. */
  #throwOff(partner) {
    if (partner.position[1] - partner.ground < CARD.near) {
      partner.forceIdle();
    } else if (partner.hurt(LARGE) === LARGE) {
      const away = Math.atan2(partner.position[0] - this.position[0], partner.position[2] - this.position[2]);
      partner.push = turned(turnOfYaw(away), [0, CARD.up, CARD.along]);
    }
  }

  /** The partner comes to the right distance for the move. */
  #pullUp(partner) {
    const distance = (this.held ? partner : this).holdDistance;
    const way = partner.position.map((part, i) => part - this.position[i]);
    const length = Math.hypot(...way) || 1;
    partner.want = this.position.map((part, i) => part + (i === 1 ? 0 : (way[i] / length) * distance));
    partner.body.velocity.fill(0);
  }

  /** Lets go of whatever it holds, without a clip for it. */
  release() {
    this.letGoOf();
    this.holdType = 0;
  }

  /** `ends`: it also asks for the clip in which it does so (0x2de770). */
  letGoOf({ ends = false } = {}) {
    const { held } = this;
    if (!held) return;
    this.standUpright();
    if (ends) this.endHold();
    held.letGo();
    held.holder = null;
    this.held = null;
  }

  // Turning round

  /** Turns to `turn`, in so many radians a step or as fast as it can: one step of it, or until it is there (0x2ddd10). */
  turnToward(speed, turn, once = false) {
    this.faceTo = [...turn];
    this.turning = once ? 1 : 2;
    this.turnSpeed = speed > 0 ? speed : this.rec.turnSpeed;
  }

  turnOn(dt) {
    if (this.turning === 0) return;
    const angle = angleBetween(this.turn, this.faceTo);
    const part = angle > 0 ? Math.min((this.turnSpeed * dt) / angle, 1) : 1;
    this.skeleton.rotation = mixTurns([0, 0, 0, 1], this.turn, this.faceTo, part);
    this.turnFirst = angleBetween(this.turn, this.faceTo) >= this.rec.turnStop * dt;
    if (this.turning === 1 || part >= 1) this.turning = 0;
  }

  setTurn(turn) {
    super.setTurn(turn);
    this.turning = 0;
  }

  rotate(angles) {
    this.turning = 0;
    return super.rotate(angles);
  }

  // Attacks in a row

  /** How long an attack still waits for its button (end of 0x2ddd70). */
  countChain(dt) {
    if (!(this.chainWait > 0)) return;
    const frames = cut(dt * cut(this.player.pace ?? 1));
    this.chainWait = Math.max(cut(this.chainWait - frames), 0);
    this.chainWindow = Math.max(cut(this.chainWindow - frames), 0);
  }
}
