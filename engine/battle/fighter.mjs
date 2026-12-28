// Everybody who fights: persons, Evas and angels, types 4 to 6 (0x2dd850). What one does with others, and what
// is done to it. A class of its own overrides what differs. Addresses are the original's, SLPM_665.74.

import { loadMarks, showHit, strike } from './combat.mjs';
import { AIR_STATE } from './body.mjs';
import { cut } from './clock.mjs';
import { Acting, HOLD, STATE } from './states.mjs';
import { blowAlong, joined, turnAlong, turned, turnOfYaw } from './turns.mjs';
import { turnFromDegrees } from '../matrix.mjs';

const RADIAN = Math.PI / 180;
const FIGHTER = 4; // the types from here up
const HIT = 1; // results of a blow
const GUARDED = 3;
const IGNORED = 4;
const LARGE = 3; // sizes of blows
const BY_PARTNER = 4;

const LONGEST_DEATH = 600;
const LONGEST_FLIGHT = 3600; // steps to look ahead, for one that nothing pulls down
const WRESTLE = { turn: 30 * RADIAN, speed: 10 }; // to face each other, and cm in a step to the right distance
const DUST_WAY = 30; // cm that the held one holds back for each puff
const THROW = 0.01;
const STEPS_OF_FEET = [1001, 1002];
const STEP_IN_WATER = 1067;

/** From the last point to the end of the fall. A fighter stays where it lies (0x2fd1b0). */
class Death {
  #owner;
  #how;
  #time = 0;

  /** Fallen: what the conditions of a fight ask for. */
  over = false;
  remove = false;

  /** `how`: what `dying` gave. */
  constructor(owner, how) {
    this.#owner = owner;
    this.#how = how;
  }

  run(dt) {
    const { state, player } = this.#owner;
    this.#time += dt;
    if (this.#time >= LONGEST_DEATH) this.over = true;
    if (this.#how === 0) this.over ||= state === STATE.down;
    else this.over ||= state === STATE.dying && (this.#how !== 1 || !player.current);
  }
}

export class Fighter extends Acting {
  mind = null;
  mindOff = false;
  superArmor = false; // it feels no blow, but loses the points
  fallKeys = []; // the frames of its clip in which a flight turns
  wrestleDistance = 0;
  comboCount = 0; // blows that landed one after the other
  comboTime = 0;

  // Being set up

  setUp() {
    super.setUp();
    loadMarks(this.world.assets);
    this.idle();
    this.mind?.start();
  }

  setMind(mind) {
    this.mind?.stop();
    this.mind = mind;
    if (this.player) mind?.start();
  }

  /** Its mind is at work: no script holds it, it isn't dying, and it has been told to begin. */
  get thinks() {
    return Boolean(this.mind) && !this.mindOff && !this.scriptHold && !this.death;
  }

  // One step (0x2ddd70)

  update(dt) {
    super.update(dt);
    this.idle(); // the weakest request: it wins if nobody asks for something else
    this.wrestle(dt);
    if (this.thinks) this.mind.think(dt);
    this.turnOn(dt);
    this.commit();
    this.turnNeck(dt);
    this.countChain(dt);
    if (this.noGrab > 0) this.noGrab -= dt;
    this.comboTime -= dt;
    if (this.comboTime <= 0) this.comboCount = 0;
  }

  /** Only Rei, 2, looks at somebody (0x304b70). Her class fills it. */
  turnNeck() {}

  /** Order 6100 (0x2de0c0). */
  afterPhysics(dt) {
    const { position, held } = this;
    if (this.turnFirst) {
      this.want = [...position];
      this.turnFirst = false;
    } else if (held) {
      const way = this.want.map((part, i) => part - position[i]);
      const allowed = [...way];
      held.limitHolder(allowed);
      this.want = position.map((part, i) => part + allowed[i]);
      this.dust += Math.hypot(...way.map((part, i) => allowed[i] - part)) / DUST_WAY;
    }
    super.afterPhysics(dt);
  }

  // Flights

  /** How fast the clip has to go to be at its next key at the top or at the landing (0x2dedf0). */
  timeFall() {
    const flight = this.body.copy();
    let y = this.position[1];
    const step = () => {
      flight.step();
      y += flight.moved[1];
      flight.moved[1] = 0;
    };
    let steps = 0;
    if (this.fallPhase % 2 === 0) {
      for (step(); flight.velocity[1] >= 0 && steps < LONGEST_FLIGHT; step()) steps += 1;
    } else {
      for (; y > this.ground && steps < LONGEST_FLIGHT; steps += 1) step();
    }
    // Who was struck in the air bounces more often than the clip has keys for. The original then reads on in what
    // comes behind them: the push of that blow (+0x2ac) and the two times of a combination (+0x2b8).
    const keys = [...this.fallKeys, ...this.push, this.chainWait, this.chainWindow];
    const left = (keys[this.fallPhase] ?? 0) - this.player.time;
    this.fallSpeed = steps > 0 ? left / steps : left;
    if (this.fallPhase === 0) this.phaseFresh = true;
    this.fallPhase += 1;
  }

  // Events of its clips (0x2defc0)

  onEvent(event) {
    switch (event.type) {
      case 'superArmor': this.superArmor = event.on !== 0; break;
      case 'attack': this.selectAttack(this.slot, event.id); break;
      case 'strikeHeld': this.#strikeHeld(event.id); break;
      case 'release': this.#letFly(event); break;
      case 'hover': this.#hang(event.on !== 0); break;
      case 'fall': this.#takeOff(event); break;
      case 'chain': this.askForChain(event); break;
      default: super.onEvent(event);
    }
  }

  /** The attacks of a combination are one clip. It is cut off after this one, unless the button comes in time. */
  askForChain({ need, idleFrame }) {
    const rate = this.chainSync();
    if (this.chainWindow > 0 || rate < need) {
      this.chainWait = 0;
      this.chainWindow = 0;
      return;
    }
    const window = cut(rate * cut(this.world.cmn(0x70) * 100));
    this.chainWait = idleFrame < 0 ? window : idleFrame - this.eventFrame;
    this.chainWindow = Math.min(window, this.chainWait);
  }

  #takeOff({ bounces, keys }) {
    this.fallKeys = keys;
    this.body.push(this.push);
    this.push = [0, 0, 0];
    this.setAir(AIR_STATE.falling);
    this.bounces = bounces;
    this.timeFall();
  }

  #hang(on) {
    if (on) this.velocity[1] = 0;
    this.setAir(on ? AIR_STATE.hovering : AIR_STATE.ground);
  }

  /** The blow of a clip for two always lands, also on one who is ridden. */
  #strikeHeld(id) {
    if (id >= 0) this.selectAttack(this.slot, id);
    const { held } = this;
    if (!held) return;
    const { ridden } = held;
    held.ridden = false;
    held.takeHit(this, 0);
    held.ridden = ridden;
  }

  /** Lets go of what it holds, and throws it if there is a force. Or comes free itself. */
  #letFly({ force, yaw, pitch }) {
    const { held, holder } = this;
    if (held) {
      if (force >= THROW) {
        const aim = turnFromDegrees([0, 0, 0, 1], pitch, yaw, 0);
        held.throwForce = turned(joined(this.turn, aim), [0, 0, -force]);
      }
      this.letGoOf();
    } else {
      holder?.letGoOf({ ends: true });
    }
  }

  changeSound(n) {
    if (!STEPS_OF_FEET.includes(n)) return n;
    if (this.inWater) return STEP_IN_WATER;
    return this.air === AIR_STATE.ground ? n : 0;
  }

  // Being hit

  get losesNoPoints() { return this.noDamageFlag || this.ridden; }

  /** 0x2df620. */
  ignoresHit(attacker, attack, mask) {
    return super.ignoresHit(attacker, attack, mask) || (this.state === STATE.getUp && !attack.ignoreInvincible);
  }

  /** `mask`: the bits of the shapes that struck, or 0 for a blow in a clip for two. Gives the result of the blow (0x2de2d0). */
  takeHit(attacker, mask) {
    const guards = this.state === STATE.guard || this.state === STATE.holdGuard;
    const hit = strike(this, attacker, mask, guards);
    if (hit.result === IGNORED) return hit.result;
    const attack = attacker.attackRecord();
    const impulse = blowAlong(attacker.turn, attack);
    if (!this.superArmor) hit.blow = this.#reel(hit, attack, impulse);
    showHit(hit, impulse);
    attacker.onHitGiven(hit);
    this.mind?.onHitTaken(hit);
    return hit.result;
  }

  /** Falls or is pushed. A guard, or one who is dying, still slides. Gives the size of the reaction. */
  #reel({ attacker, result }, attack, impulse) {
    let size = 0;
    if (this.ridden && !this.death && result !== GUARDED) impulse.fill(0);
    else if (!this.death && result !== GUARDED) size = this.#sizeOf(attacker, attack);
    if (size > 0) size = this.hurt(size);
    if (size === LARGE) this.push = [...impulse];
    impulse[1] = 0;
    if (size === LARGE) this.setTurn(turnAlong(impulse));
    else this.body.push(impulse);
    return size;
  }

  #sizeOf(attacker, { blow }) {
    if (this.state === STATE.hold && attacker === this.partner) return BY_PARTNER;
    return this.air === AIR_STATE.falling ? LARGE : blow;
  }

  /** 0x2dfc80. */
  die() {
    this.death = new Death(this, this.dying());
  }

  // Hitting

  /** 0x2de580. */
  onHitGiven(hit) {
    if (hit.result === HIT) {
      const { world } = this;
      this.comboCount += 1;
      this.comboTime = world.cmn(0x74);
      if (hit.victim.type >= FIGHTER && !this.isFriend(hit.victim)) {
        this.addSync(this.comboCount * world.cmn(0x3c) + world.cmn(0x30), world.cmn(4));
      }
    }
    this.mind?.onHitGiven(hit);
  }

  // Holding. The hands are free or not by `held`, and `holdType` says what for

  /** Its hands have reached that one (0x2de6d0). */
  seize(victim) {
    victim.holder = this;
    this.held = victim;
    if (!victim.getGrabbed(this)) {
      victim.holder = null;
      this.held = null;
      return false;
    }
    if (this.holdType === HOLD.wrestling) this.mind?.onWrestle();
    this.rideAction = 0;
    return true;
  }

  /** Whether that one can hold it (0x2de940). */
  getGrabbed(by) {
    if ([STATE.getUp, STATE.down, STATE.hurt].includes(this.state) || this.noGrab > 0 || this.superArmor || this.death) return false;
    showHit({ attacker: by, victim: this, result: 0, blow: 0, real: 0, raw: 0 }, blowAlong(by.turn, by.attackRecord()));
    this.holdType = by.holdType;
    this.rideAction = 0;
    this.wrestleDistance = Math.hypot(this.position[0] - by.position[0], this.position[2] - by.position[2]);
    this.hold(true);
    if (this.holdType === HOLD.wrestling) this.mind?.onWrestle();
    return true;
  }

  /** Nobody holds it any more (0x2dea80). */
  letGo() {
    this.standUpright();
    this.endHold();
  }

  /** It can shorten the way of the one who holds it, in place. Only the arms of 213 do. */
  limitHolder() {}

  /** Things sit in the hands of whoever holds them, fighters stand (vt 0xc0). */
  followHolder() {}

  /** Both answer what the other does. The one who is held keeps its distance (0x2deb10). */
  wrestle(dt) {
    const { partner } = this;
    if (!partner) return;
    if (this.state !== STATE.hurt) {
      if (partner.rideAction === 3) this.shakenOff();
      else if (partner.rideAction === 2) this.beRidden();
    }
    const { holder } = this;
    if (!holder) return;
    this.hold();
    const from = holder.position;
    const way = this.position.map((part, i) => part - from[i]);
    const turn = turnAlong(way);
    this.turnToward(WRESTLE.turn, turn);
    holder.turnToward(WRESTLE.turn, joined(turn, turnOfYaw(Math.PI)));
    const step = WRESTLE.speed * dt;
    const missing = this.holdDistance - this.wrestleDistance;
    this.wrestleDistance += Math.min(Math.max(missing, -step), step);
    const part = this.wrestleDistance / (Math.hypot(way[0], way[2]) || 1);
    this.want = [from[0] + way[0] * part, from[1], from[2] + way[2] * part];
  }

  /** 0x2de220. */
  onRemoved(other) {
    if (other === this.held) this.letGoOf({ ends: true });
    this.mind?.onRemoved(other);
    super.onRemoved(other);
  }

  // The sync rate. Only Eva 01 has one, see cast/eva01.mjs

  /** For the points of its blows (vt 0xdc). */
  damageSync() { return 0; }

  /** For combinations of blows and for grabbing (vt 0xe0). */
  chainSync() { return 1; }

  /** For walking, steps and jumps (vt 0xe4). */
  speedSync() { return 0.5; }

  /** Not above `most` (vt 0xec). */
  addSync() {}

  /** `now`: what is shown changes too (vt 0xe8). */
  setSync() {}

  // Commands of the scripts, beside those of every `Character`

  /** It turns with its own speed. A mind that knows waypoints does it instead (0x339170). */
  turnTo({ angle, x, z }) {
    const [ownX, , ownZ] = this.position;
    const yaw = angle === undefined ? Math.atan2(ownX - (x ?? ownX), ownZ - (z ?? ownZ)) : angle * RADIAN;
    this.awaits = 'turn';
    if (this.mind?.faceAngle) this.mind.faceAngle(yaw);
    else this.turnToward(0, turnOfYaw(yaw));
    return true;
  }

  /** `<chrmove>`, for the mind's list of waypoints. */
  walkTo(place, options) { return this.mind?.walkTo?.(place, options) ?? false; }

  get walks() { return this.mind?.walks ?? false; }

  /** An endless clip counts as over, and so does everything that isn't from a script (0x2f1de0). */
  get busy() {
    if (this.gone) return false;
    if (this.awaits === 'turn') return this.mind?.faces ?? this.turning !== 0;
    return this.requests.length > 0 || (this.state === STATE.script && !this.player.done);
  }

  /** `<chranm>`: at once, or after the clips that still play. */
  startClip({ direct, ...clip }) {
    if (direct || this.player.running?.loops === -1) this.player.clear();
    this.playScript(clip);
  }

  linkTo(node) {
    if (!super.linkTo(node)) return false;
    this.setScriptHold(true);
    return true;
  }

  /** The script is over that hung it on the place (0x2eaa70). */
  letGoOfScript() {
    this.link = null;
    this.setScriptHold(false);
  }
}
