// Number 113, Penpen in the music room of fight 14 (0x32ed30). He strolls about as long as he sees and hears nobody, runs
// from Shinji, and charges at him in a corner. A desk in his way makes him turn round and look. Distances are in cm.
// Addresses are the original's, SLPM_665.74.

import { distanceToBody, distanceToWall } from '../sight.mjs';
import { STATE } from '../states.mjs';
import { ComputerMind } from './computer.mjs';

const RADIAN = Math.PI / 180;
const SHINJI = 1;
const DESK = 304;
const CHARGE = 0; // techniques
const CALM = 1;

const FRONT = 135 * RADIAN; // to either side: here he sees, behind him he only hears
const NOTICES = { ahead: 250, behind: 160, running: 400 };
const BACK = 115 * RADIAN; // Shinji has to be farther round than this to catch him
const SAFE = 60; // steps after a charge in which nobody catches him

const AWAY = { turn: 140, chance: 80 }; // degrees from the way to Shinji
const SIDES = 45 * RADIAN;
const TURNS = { ahead: [80, 200], left: [200, 80], right: [80, 80] }; // degrees, and how many more by chance: by where the desk is
const FAR = 5000; // where he goes to. He never comes there
const CLOSE = 40; // to a desk
const ROOM = 400; // this much has to be free for a flight
const DIRECTIONS = 36;
const SHOULDER = 3.2; // how far beside him it has to be free too
const HEIGHT = 50; // of his look at the walls

const CORNERED = { near: 140, far: 400 };
const LOOKS = 60; // steps
const AGAIN = 15 * RADIAN;
const THREATS = new Set([STATE.walk, STATE.grab, STATE.holdWalk]);

const VOICE = { strolls: [121, 122], flees: 123, turns: 124, charges: 125 };
const SPEAKER = 11;
const TO_SAY = 2; // only a voice

/** Which way one looks who has turned by `yaw`. */
const wayOf = (yaw) => [-Math.sin(yaw), 0, -Math.cos(yaw)];
const ahead = (from, way, distance) => from.map((part, i) => part + way[i] * distance);

export class PenpenMind extends ComputerMind {
  changesStance = false;
  getsUp = true;
  /** He runs at Shinji, and through him. */
  isCharging = false;
  #timer = 0;
  #safe = 0;
  #reason = 'desk'; // to turn round: a desk, or nobody follows any more
  #deskAt = 'right'; // the original never sets it at the start, and what it finds there counts as this one
  #looksForWay = false; // after a charge

  constructor(owner) {
    super(owner);
    Object.assign(this.states, {
      stroll: { enter: () => this.#beginStroll(), update: (dt) => this.#stroll(dt) },
      flee: { enter: () => this.#beginFlight(), update: (dt) => this.#flee(dt) },
      turn: { enter: () => this.#beginTurn(), update: (dt) => this.#turn(dt), exit: () => this.stopFacing() },
      charge: { enter: () => this.#beginCharge(), update: () => this.#chargeOn(), exit: () => this.#endCharge() },
    });
  }

  /** 0x32f1a0. */
  start() {
    super.start();
    this.target = this.others(({ n, death }) => n === SHINJI && !death)[0] ?? null;
    if (this.target) this.setState('turn');
  }

  /** From behind only, and not during a charge or just after it (0x32f250). */
  get canBeCaught() {
    return !this.isCharging && this.#safe <= 0 && Math.abs(this.angleTo(this.target)) > BACK;
  }

  get #isSilent() { return !this.arena.fight?.speaking(TO_SAY, SPEAKER); }

  #say(voice) {
    if (this.#isSilent) this.arena.fight?.say({ voice, kind: TO_SAY, speaker: SPEAKER });
  }

  // What he sees

  /** Whether Shinji is near enough to run from (0x330810). */
  #notices(isWary) {
    const { target } = this;
    const distance = this.distanceTo(target);
    if (isWary) return distance < NOTICES.running;
    if (Math.abs(this.angleTo(target)) <= FRONT) return distance < NOTICES.ahead;
    return distance < NOTICES.behind && !target.isLeaping;
  }

  get #desks() { return this.arena.objects.filter(({ n }) => n === DESK); }

  /** A desk right ahead of him, or 45 degrees beside. The walls don't count, but he remembers the side of them too (0x330410). */
  #meetsDesk() {
    const { arena, owner } = this;
    const { position, yaw } = owner;
    const ways = [['right', wayOf(yaw - SIDES)], ['left', wayOf(yaw + SIDES)], ['ahead', wayOf(yaw)]];
    const find = (reach) => ways.find(([, way]) => reach(way) < CLOSE)?.[0];
    for (const desk of this.#desks) {
      const side = find((way) => distanceToBody(desk, position, way));
      if (side) {
        this.#deskAt = side;
        return true;
      }
    }
    this.#deskAt = find((way) => distanceToWall(arena.place, ahead(position, [0, 1, 0], 2 * HEIGHT), way)) ?? this.#deskAt;
    return false;
  }

  /** How far it is that way to the farthest of all that is in it, or null if something is nearer than `ROOM` (0x330120). */
  #roomAlong(way, from = this.owner.position) {
    const bodies = [this.target, ...this.#desks].map((one) => distanceToBody(one, from, way));
    const all = [...bodies, distanceToWall(this.arena.place, ahead(from, [0, 1, 0], HEIGHT), way)];
    return all.some((distance) => distance < ROOM) ? null : Math.max(0, ...all.filter(Number.isFinite));
  }

  /** The direction with the most room, of 36. `null` if there is none (0x32fe40). */
  #freeWay() {
    const { position, yaw } = this.owner;
    let [best, most] = [null, 0];
    for (let i = 0; i < DIRECTIONS; i += 1) {
      const way = wayOf(yaw + (i * 2 * Math.PI) / DIRECTIONS);
      const room = this.#roomAlong(way);
      const isFree = room !== null && [-1, 1].every((side) => (
        this.#roomAlong(way, ahead(position, wayOf(yaw + (side * Math.PI) / 2), SHOULDER)) !== null));
      if (isFree && room > most) [best, most] = [way, room];
    }
    return best;
  }

  /** Away from Shinji, by chance to one side. Only after a charge does he look first where there is room (0x32fd20). */
  #wayOut() {
    const { owner } = this;
    const turn = this.angleTo(this.target) + (AWAY.turn + this.arena.dice.below(AWAY.chance)) * RADIAN;
    const way = wayOf(owner.yaw + turn);
    const free = this.#looksForWay && this.#roomAlong(way) === null ? this.#freeWay() : null;
    this.#looksForWay = false;
    return free ?? way;
  }

  #go(way, run) { this.addPoint(ahead(this.owner.position, way, FAR), { run }); }

  /** By a desk or by anything that he ran into. The time after a charge passes here. */
  #isStopped(dt) {
    this.#safe = Math.max(this.#safe - dt, 0);
    return this.#meetsDesk() || this.owner.bumped;
  }

  // His states

  /** 0x32f2c0. */
  #beginStroll() {
    this.stand();
    this.#go(this.#wayOut(), false);
    this.#timer = 0;
  }

  /** 0x32f330. */
  #stroll(dt) {
    const { arena, owner } = this;
    if (this.#isStopped(dt)) {
      const [least, chance] = TURNS[this.#deskAt];
      this.#go(wayOf(owner.yaw + (least + arena.dice.below(chance)) * RADIAN), false);
      owner.bumped = false;
    }
    if (this.#notices(this.target.isRunning)) {
      this.clear();
      this.setState('flee');
    }
    if (this.#timer >= LOOKS) return;
    this.#timer += dt;
    if (this.#timer >= LOOKS && this.#isSilent) this.#say(VOICE.strolls[arena.dice.next() & 1]);
  }

  /** 0x32f500. */
  #beginFlight() {
    if (!this.walks) this.#go(this.#wayOut(), true);
    this.owner.bumped = false;
    this.#say(VOICE.flees);
  }

  /** 0x32f5c0. */
  #flee(dt) {
    const { owner } = this;
    if (this.#isStopped(dt)) {
      this.#reason = 'desk';
      this.setState('turn');
      owner.bumped = false;
    }
    if (this.#notices(true)) return;
    this.#reason = 'lost';
    this.setState('turn');
  }

  /** 0x32f6a0. */
  #beginTurn() {
    this.#timer = 0;
    this.faceTarget();
    this.#say(VOICE.turns);
    this.clear();
  }

  /** 0x32f730. */
  #turn(dt) {
    const distance = this.distanceTo(this.target);
    if (this.#reason === 'desk') {
      if (distance < CORNERED.near && THREATS.has(this.target.state)) this.setState('charge');
      else if (distance > CORNERED.far) {
        this.owner.attack(CALM);
        this.setState('stroll');
      }
    } else {
      if (distance < CORNERED.far) this.setState('flee');
      this.#timer += dt;
      if (this.#timer > LOOKS) this.setState('stroll');
    }
    if (!this.faces && Math.abs(this.angleTo(this.target)) > AGAIN) this.faceTarget();
  }

  /** 0x32f8d0. */
  #beginCharge() {
    this.clear();
    this.faceTarget();
  }

  /** 0x32f910. */
  #chargeOn() {
    const { owner } = this;
    switch (this.stage) {
      case 0:
        if (this.faces) return;
        owner.attack(CHARGE);
        break;
      case 1:
        if (owner.state !== STATE.attack) return;
        this.isCharging = true;
        this.#say(VOICE.charges);
        break;
      case 2:
        if (owner.state !== STATE.idle) return;
        this.isCharging = false;
        this.#looksForWay = true;
        break;
      default:
        if (owner.state === STATE.idle) this.setState('flee');
        return;
    }
    this.stage += 1;
  }

  /** 0x32fa40. */
  #endCharge() {
    this.clear();
    this.#safe = SAFE;
  }
}
