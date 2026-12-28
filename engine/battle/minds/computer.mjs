// The base of all who think for themselves: points to go to, a target, and states that follow one another
// (0x31ebb0). What to do and when is for the class of each fight, there is no difficulty and no common plan.
// Addresses are the original's, SLPM_665.74.

import { DEFAULT_MOTION } from '../../../formats/parameters.mjs';
import { AIR_STATE } from '../body.mjs';
import { HOLD, SLOT, STATE } from '../states.mjs';
import { wrap } from '../turns.mjs';
import { QueueMind } from './queue.mjs';

const GRAB = 200; // as a technique: to wrestle
const NO_TARGET = 100; // a stage that no state has
const GOES_ON = 1; // the stage in which the state after an attack begins
const STRUGGLE = 120; // steps, then it does something about it
const ANSWERS = [1, 3]; // to being held: a blow, or away with him

const isInTheAir = ({ air }) => air === AIR_STATE.falling;
const isOfTheAir = ({ motionId }) => motionId >= SLOT.airAttack && motionId < SLOT.attack;
const lies = ({ state, slot }) => state === STATE.down || state === STATE.getUp || slot === SLOT.thrown;

/** The angle between where `one` looks and `place`: 0 straight ahead, positive to its left. */
const angleOf = ({ position, yaw }, place) => wrap(Math.atan2(position[0] - place[0], position[2] - place[2]) - yaw);

export class ComputerMind extends QueueMind {
  keeps = false;
  target = null;
  /** It gets up as soon as it can. */
  getsUp = false;
  /** Its combinations go on by themselves. */
  chains = false;
  /** How far a state has come (`step` in the notes). Every `setState` puts it back to 0. */
  stage = 0;
  #plan = {}; // what `startAttack` was told
  #struggle = 0;

  /** By name `{ enter, update, exit }`, each of them may be missing. Classes add their own. */
  states = {
    idle: {},
    attack: { enter: () => this.enterAttack(), update: (dt) => this.updateAttack(dt), exit: () => this.exitAttack() },
    wrestle: { enter: () => this.enterWrestle(), update: (dt) => this.updateWrestle(dt), exit: () => this.exitWrestle() },
  };

  /** The name of the state that it is in, and of the one that comes. */
  state = 'idle';
  nextState = null;

  // Its step (0x31f010)

  think(dt) {
    super.think(dt);
    const { owner } = this;
    if (this.target && (this.target.death || this.target.away)) {
      this.targetLost();
      this.target = null;
    }
    this.#runState(dt);
    if (this.getsUp && owner.state === STATE.down) owner.getUp();
    if (this.chains && owner.chainWindow > 0) this.goOnWithChain();
  }

  /** `exit` may choose another state yet, but what `enter` chooses is forgotten (0x269c10). */
  #runState(dt) {
    if (this.nextState) {
      this.states[this.state].exit?.();
      this.state = this.nextState;
      this.states[this.state].enter?.();
      this.nextState = null;
    }
    this.states[this.state].update?.(dt);
  }

  /** From the next step on, if a state asks for it itself (0x31f000). */
  setState(name) {
    this.stage = 0;
    this.nextState = name;
  }

  /** What to do now that there is nothing to do (vt 0x64). */
  toIdle() { this.setState('idle'); }

  /** 0x31efd0. */
  targetLost() { this.toIdle(); }

  onRemoved(other) {
    if (this.target === other) {
      this.targetLost();
      this.target = null;
    }
    super.onRemoved(other);
  }

  onWrestle() { this.setState('wrestle'); }

  // Where the others are. Distances are between the feet, in cm, and angles in radians

  distanceTo({ position }) {
    const own = this.owner.position;
    return Math.hypot(own[0] - position[0], own[2] - position[2]);
  }

  /** 0 if it looks at that one, positive if that one stands on its left (0x31f230). */
  angleTo(one) { return angleOf(this.owner, one.position); }

  /** 0 if the target looks at it (0x31f370). */
  get angleFromTarget() { return angleOf(this.target, this.owner.position); }

  /** All others that `fits`, the oldest first (0x2fb760). Nobody finds one who is away (0x2fba10). */
  others(fits = () => true) {
    return this.arena.fighters.filter((one) => one !== this.owner && !one.away && fits(one));
  }

  /** Nobody who is on no side has friends. */
  nearestEnemy(fits = ({ death }) => !death) {
    const enemies = this.others((one) => fits(one) && !this.owner.isFriend(one));
    return enemies.sort((a, b) => this.distanceTo(a) - this.distanceTo(b))[0] ?? null;
  }

  /** Goes on turning until it looks at the target, or `angle` beside it (0x31f0f0). */
  faceTarget(angle = 0) { this.faceCharacter(this.target, angle); }

  /** 0x31f0e0. */
  followTarget(options) { this.addFollow(this.target, options); }

  // Chance

  /** `part` is 1 for always. */
  chance(part) { return this.arena.dice.next() * 2 ** -32 < part; }

  // Attacks

  /** The line of a technique in the table of attacks: `{ near, far, ... }`, or that of nobody (0x2fb510). */
  motionOf(technique) {
    return this.arena.attacksOf(this.owner.n)?.get(SLOT.attack + technique) ?? DEFAULT_MOTION;
  }

  /**
   * Which of its attacks reach `one` from here, by their place in the table. In the air it counts only those
   * of the air, from 1 on (0x31f450).
   */
  usableAttacks(one = this.target) {
    const motions = [...(this.arena.attacksOf(this.owner.n)?.values() ?? [])];
    const distance = this.distanceTo(one);
    const flies = isInTheAir(this.owner);
    let angle = this.angleTo(one);
    let counted = 0;
    const found = [];
    motions.forEach((motion, i) => {
      if (flies ? !isOfTheAir(motion) : motion.motionId < SLOT.attack) return;
      if (flies) counted += 1;
      const { near, far, direction } = motion;
      if (!(near < distance && distance < far)) return;
      const half = motion.angle / 2;
      if (direction + half > Math.PI) {
        if (angle < 0) angle += 2 * Math.PI; // stays so for the attacks after this one
      } else if (direction - half < -Math.PI && angle > 0) angle -= 2 * Math.PI;
      if (Math.abs(direction - angle) < half) found.push(flies ? counted : i);
    });
    return found;
  }

  /**
   * Strikes with that technique, and then turns to the state `after`. `approach`: walks to the right distance first,
   * `face`: turns first, `delay`: steps to wait while the target lies (0x31f750).
   */
  startAttack(after, technique, { approach = false, face = false, delay = 0 } = {}) {
    this.#plan = { after, technique, approach, face, delay };
    this.setState('attack');
  }

  /** The state after an attack does not begin with stage 0. */
  #leaveAttack(stage) {
    this.setState(this.#plan.after);
    this.stage = stage;
  }

  enterAttack() { this.stand(); }

  exitAttack() { this.stand(); }

  /** Forgets where it was going and what it was turning to. */
  stand() {
    this.clear();
    this.stopFacing();
  }

  /** Stages 0 and 1 go there and turn, 2 strikes, 3 waits for the end of the clip (0x31f7b0). */
  updateAttack(dt) {
    const { owner, target } = this;
    const { technique } = this.#plan;
    if (!target) this.#leaveAttack(NO_TARGET);
    else if (this.stage === 3) {
      if (owner.state !== (technique === GRAB ? STATE.grab : STATE.attack)) this.#leaveAttack(GOES_ON);
    } else if (this.stage < 3) {
      if (this.stage < 2 && !this.#getReady()) return;
      if (this.faces || this.#waits(dt)) return;
      if (technique === GRAB) owner.grab(HOLD.wrestling);
      else owner.attack(technique);
      this.stage += 1; // also if it was refused
    }
  }

  #getReady() {
    const { approach, face, technique } = this.#plan;
    if (this.stage === 0 && approach) this.#approach(this.motionOf(technique));
    if (this.walks) return false;
    if (face) this.faceTarget();
    this.stage += 1;
    return true;
  }

  #approach({ near, far }) {
    const distance = this.distanceTo(this.target);
    if (distance > far) this.followTarget({ radius: far });
    else if (distance < near) this.followTarget({ radius: near });
  }

  #waits(dt) {
    const plan = this.#plan;
    if (!(plan.delay > 0) || !lies(this.target)) return false;
    plan.delay -= dt;
    if (plan.delay < 0) this.stage = 0;
    return true;
  }

  // Wrestling

  enterWrestle() {
    this.#struggle = 0;
    this.stage = 0;
  }

  exitWrestle() {}

  /** Once in each hold it strikes, or pushes the other away (0x31fb30). */
  updateWrestle(dt) {
    const { owner } = this;
    if (!owner.partner && owner.state !== STATE.ride) {
      this.toIdle();
      return;
    }
    if (this.stage !== 0) return;
    this.#struggle += dt;
    if (this.#struggle < STRUGGLE) return;
    const first = this.arena.dice.next() & 1;
    if (!owner.rideAttack(ANSWERS[first])) owner.rideAttack(ANSWERS[1 - first]);
    this.stage += 1;
  }
}
