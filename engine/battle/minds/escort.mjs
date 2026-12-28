// Number 118, the Evas 00 and 02 in fight 16: each stays near the player until an enemy comes near, strikes at him or
// gets out of his way, and steps back after each blow that lands (0x333420). Addresses are the original's, SLPM_665.74.

import { STATE } from '../states.mjs';
import { HelperMind } from './helper.mjs';

const ENEMY = { near: 300, lost: 400 }; // cm
const PLAYER = { near: 300, far: 500 };
const PERIOD = 300; // steps for one way
const IN_FRONT = Math.PI / 3; // of the enemy, to each side
const STEPS = [0, 2, 1, 3]; // directions, by lot
const BACK = 3;
const REST = { steps: 180, far: 200, radius: 50, still: 3, stuck: 20 }; // after a blow. cm but for the last, steps
const BEHIND = { far: 300, radius: 200 }; // the player, seen from the enemy

export class EscortMind extends HelperMind {
  getsUp = true;
  #left = 0; // steps for what it does now
  #still = 0; // steps in which it hasn't moved
  #last = [0, 0, 0];

  constructor(owner) {
    super(owner);
    Object.assign(this.states, {
      follow: { enter: () => this.stand(), update: (dt) => this.#follow(dt) },
      fight: { enter: () => this.stand(), update: (dt) => this.#fight(dt) },
      rest: { enter: () => this.stand(), update: (dt) => this.#rest(dt), exit: () => this.stand() },
    });
  }

  /** 0x3336a0. Unlike other helpers it doesn't look for the angel yet. */
  start() {
    super.start();
    this.target = null;
    this.setState('follow');
  }

  /** 0x333ad0. */
  toIdle() { this.setState('follow'); }

  /** 0x3344c0. */
  onHitGiven() { this.setState('rest'); }

  /** The first enemy that it finds is its own until he is gone. */
  #findEnemy() {
    const { player } = this.arena;
    this.target ??= this.others((one) => one !== player && !one.death && !this.owner.isFriend(one))[0] ?? null;
    return this.target !== null;
  }

  // Near the player

  /** 0x333710. */
  #follow(dt) {
    const { player } = this.arena;
    if (!player || !this.#findEnemy()) return;
    if (this.distanceTo(this.target) < ENEMY.near) {
      this.setState('fight');
      return;
    }
    this.#countDown(dt);
    if (this.walks || !this.owner.isFree) return;
    this.faceCharacter(player);
    const distance = this.distanceTo(player);
    if (distance > PLAYER.far) this.addFollow(player, { radius: PLAYER.near, run: true });
    else if (distance > PLAYER.near) this.walk(0);
    this.#left = PERIOD;
  }

  /** Once its time is over it forgets where it was going. */
  #countDown(dt) {
    if (!(this.#left > 0)) return;
    this.#left -= dt;
    if (this.#left <= 0) this.clear();
  }

  // Near the enemy

  /** 0x333940. */
  #fight(dt) {
    if (!this.target || this.distanceTo(this.target) > ENEMY.lost) {
      this.toIdle();
      return;
    }
    if (this.stage > 1) return;
    const avoids = this.#avoid();
    if (avoids || this.stage === 1) {
      this.stage = avoids ? 1 : 0;
      return;
    }
    const isOnItsWay = this.#left > 0;
    this.#countDown(dt);
    if (isOnItsWay && this.#left > 0 && this.walks) return;
    if (this.arena.draw() & 1) this.#strike();
    else this.#runBehind();
  }

  /** Guards or steps aside, if he strikes at it (0x334160). */
  #avoid() {
    const { owner, target } = this;
    const angle = Math.abs(this.angleFromTarget);
    if (target.state !== STATE.attack || angle >= IN_FRONT) return false;
    const { near, far } = target.motionRecord();
    const distance = this.distanceTo(target);
    if (distance >= near + far || distance <= near) return false;
    if (this.arena.draw() & 1) return owner.guard();
    return owner.step(STEPS[this.arena.draw() & 3], false);
  }

  /** 0x334090. */
  #strike() {
    this.startAttack('fight', this.chance(0.5) ? 0 : 1, { approach: true, face: true });
  }

  /** To the other side of the player (0x334390). */
  #runBehind() {
    const { arena: { player }, owner, target } = this;
    if (!owner.isFree) this.faceTarget();
    const way = player.position.map((part, i) => part - target.position[i]);
    const length = Math.hypot(...way) || 1;
    const place = player.position.map((part, i) => part + (way[i] / length) * BEHIND.far);
    this.addPoint(place, { radius: BEHIND.radius, run: true });
    this.#left = PERIOD;
  }

  // After a blow

  /** A step back, and then for three seconds a walk here and there (0x333b20). */
  #rest(dt) {
    const { arena, owner } = this;
    if (!this.target) {
      if (!arena.player) return;
      if (!this.#findEnemy()) {
        this.toIdle();
        return;
      }
    }
    if (this.stage === 0) {
      if (!owner.isFree) return;
      this.faceTarget();
      this.stage = 1;
    }
    if (this.stage === 1) {
      if (this.faces) return;
      this.step(BACK);
      this.stage = 2;
      return;
    }
    if (this.stage === 2) {
      if (owner.state === STATE.step) return;
      this.#left = REST.steps;
      this.#still = 0;
      this.#last = [...owner.position];
      this.stage = 3;
    }
    this.#stroll(dt);
  }

  #stroll(dt) {
    this.#left -= dt;
    if (this.#left <= 0) {
      this.setState('follow');
      return;
    }
    this.#watchStep(dt);
    if (this.walks) return;
    const { arena: { draw }, owner: { position } } = this;
    const [x, z] = [draw(), draw()].map((lot) => lot * 2 ** -32 - 0.5);
    const far = (draw() % REST.far) / (Math.hypot(x, z) || 1);
    this.addPoint([position[0] + x * far, position[1], position[2] + z * far], { radius: REST.radius });
  }

  /** If something holds it up, it chooses another way. */
  #watchStep(dt) {
    const { position } = this.owner;
    if (position.some((part, i) => Math.abs(part - this.#last[i]) > REST.still)) {
      this.#still = 0;
      this.#last = [...position];
      return;
    }
    this.#still += dt;
    if (this.#still < REST.stuck) return;
    this.clear();
    this.#still = 0;
  }
}
