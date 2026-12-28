// Number 116, Doctor Katsuragi in fight 16: he looks for the player, and as soon as there is no wall between them he
// draws lots for what to do next (0x331f10). Addresses are the original's, SLPM_665.74.

import { cut } from '../clock.mjs';
import { HOLD, SLOT, STATE } from '../states.mjs';
import { ComputerMind } from './computer.mjs';

const SIGHT = 1000; // cm
const NEAR = 150;
const WEAK = 0.3; // of his points
const RADIAN = Math.PI / 180;

/** What he does next, `[drawn below, { walk or blow }]`, as long as he is strong and then. */
const LOTS = {
  strong: [[0.3, { walk: 1 }], [0.5, { walk: 2 }], [0.8, { blow: 1 }], [1, { blow: 2 }]],
  weak: [[0.2, { walk: 1 }], [0.3, { walk: 2 }], [0.5, { blow: 1 }], [0.7, { blow: 2 }], [1, { blow: 3 }]],
};
const GRAB = -1;
/** Techniques of each blow. 0 and 1 are for one who is near, 2 and 3 for one who is far. */
const BLOWS = { 1: { near: 0, far: 2 }, 2: { near: 1, far: GRAB }, 3: { near: GRAB, far: 3 } };
const LYING = 180; // steps that he waits for one who lies
const REACH = 100 - SLOT.attack; // the line of the table with how far he can grab
const WALK = { seconds: 1, wall: 150 };
const ASTRAY = { steps: 30, spread: 80, far: 200, radius: 100 }; // degrees and cm
const HOLDS = { steps: 20, action: 2, clip: 1 }; // before he strikes the one in his hands

const [FORWARD, BACK] = [0, 3];
const lengthOf = (way) => Math.hypot(...way) || 1;

export class KatsuragiMind extends ComputerMind {
  getsUp = true;
  #timer = 0; // steps while he is astray, seconds while he walks
  #walk = 0;
  #blow = 0;
  #backwards = false;
  #held = 0; // steps

  constructor(owner) {
    super(owner);
    Object.assign(this.states, {
      search: { update: (dt) => this.#search(dt) },
      choose: { enter: () => this.#forget(), update: () => this.#choose() },
      walk: { enter: () => this.#getGoing(), update: (dt) => this.#goOn(dt), exit: () => this.stand() },
      strike: { enter: () => this.stand(), update: () => this.#strike() },
      grab: { enter: () => { this.stage = 0; }, update: () => this.#grab() },
    });
  }

  /** 0x332290. */
  start() {
    super.start();
    this.setState('search');
  }

  /** 0x332d40. */
  toIdle() { this.setState('choose'); }

  /** From his feet to those of the target, 1 long. */
  get #ahead() {
    const way = this.target.position.map((part, i) => part - this.owner.position[i]);
    const length = lengthOf(way);
    return way.map((part) => part / length);
  }

  #wallWithin(distance) {
    return this.arena.place?.wallAhead(this.owner.position, this.#ahead, distance) ?? false;
  }

  /** Whether a wall of the place is between them (0x332fc0). */
  get #isBlocked() { return this.#wallWithin(this.distanceTo(this.target)); }

  // Looking for him

  /** 0x3322d0. */
  #search(dt) {
    const { player } = this.arena;
    if (!this.target && player && !player.death) this.target = player;
    if (!this.target) return;
    this.#goAstray(dt);
    const distance = this.distanceTo(this.target);
    if (!(distance > 0 && distance < SIGHT) || this.#isBlocked) return;
    this.clear();
    if (this.owner.isFree) this.faceTarget();
    this.setState('choose');
  }

  /**
   * Runs about for half a second at a time. It should be up to 40 degrees beside the way to him, but the original turns
   * about the wrong axis: only the part along z gets shorter. It also compares a square with a length, so he runs
   * at walls that are near (0x333080).
   */
  #goAstray(dt) {
    this.#timer -= dt;
    if (this.#timer <= 0) {
      this.clear();
      this.#timer = 0;
    }
    if (this.walks) return;
    const { arena, owner: { position } } = this;
    const [x, y, z] = this.#ahead;
    const angle = ((arena.draw() % ASTRAY.spread) - ASTRAY.spread / 2) * RADIAN;
    const far = arena.draw() % ASTRAY.far;
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
    const way = [x, y * cos - z * sin, y * sin + z * cos];
    const wall = arena.place?.wallOn(position, way);
    const isNear = (distance) => (way[0] * distance) ** 2 + (way[2] * distance) ** 2 < far;
    if (wall && (isNear(wall.near) || isNear(wall.far))) return;
    this.#timer = ASTRAY.steps;
    this.addPoint(position.map((part, i) => part + way[i] * far), { radius: ASTRAY.radius, run: true });
  }

  // What to do next

  /** 0x3323b0. */
  #forget() {
    this.#walk = 0;
    this.#blow = 0;
  }

  /** 0x3323c0. */
  #choose() {
    const { owner, target } = this;
    if (target && !owner.isFree) this.faceTarget();
    if (!target || this.distanceTo(target) > SIGHT || this.#isBlocked) {
      this.setState('search');
      return;
    }
    const lot = this.arena.draw() * 2 ** -32;
    const lots = owner.hp / owner.hpMax > WEAK ? LOTS.strong : LOTS.weak;
    const { walk = 0, blow = 0 } = lots.find(([below]) => lot < below)[1];
    this.#walk = walk;
    this.#blow = blow;
    if (walk > 0) this.#timer = WALK.seconds;
    this.setState(walk > 0 ? 'walk' : 'strike');
  }

  // Walking, up to him or away from him

  /** 0x3326c0. */
  #getGoing() {
    this.stand();
    this.#backwards = false;
    this.stage = 0;
  }

  /** 0x332700. */
  #goOn(dt) {
    const { owner, target } = this;
    if (!target) {
      this.setState('search');
      return;
    }
    if (this.stage === 0 && !this.#findWay()) return;
    this.stage = 1;
    if (owner.isFree) this.faceTarget();
    this.walk(this.#backwards ? BACK : FORWARD);
    this.#timer = cut(this.#timer - cut(dt / 60));
    if (this.#timer < 0) this.setState('choose');
    if (!this.#backwards && this.distanceTo(target) < NEAR) this.setState('choose');
  }

  /**
   * To be able to walk backwards there would have to be no wall behind him. But the original looks for one towards
   * the target, and takes one for a free way. So mostly he comes nearer, or strikes at once (0x332e90).
   */
  #findWay() {
    const isFar = this.distanceTo(this.target) > NEAR;
    const isWall = this.#wallWithin(WALK.wall);
    if (this.#walk === 1) {
      this.#backwards = !isFar;
      return isFar || !this.#strikeInstead(isWall, 1);
    }
    this.#backwards = isWall;
    return isWall || !this.#strikeInstead(!isFar, 2);
  }

  #strikeInstead(does, blow) {
    if (!does) return false;
    this.#walk = 0;
    this.#blow = blow;
    this.setState('strike');
    return true;
  }

  // Striking

  /** 0x332950. */
  #strike() {
    if (!this.target) {
      this.setState('search');
      return;
    }
    if (this.#isBlocked) {
      this.setState('choose');
      return;
    }
    const technique = BLOWS[this.#blow]?.[this.distanceTo(this.target) > NEAR ? 'far' : 'near'];
    if (technique === GRAB) this.setState('grab');
    else if (technique !== undefined) this.startAttack('choose', technique, { face: true, delay: LYING });
  }

  /** Runs up to him, turns to him and takes hold of him (0x332af0). */
  #grab() {
    if (!this.target) {
      this.setState('search');
    } else if (this.#isBlocked) {
      this.setState('choose');
    } else if (this.stage === 3) {
      this.toIdle();
    } else if (this.stage === 2) {
      if (this.faces) return;
      this.owner.grab(HOLD.wrestling);
      this.stage += 1;
    } else {
      if (this.stage === 0) this.#runUp();
      if (this.walks || !this.owner.isFree) return;
      this.faceTarget();
      this.stage += 1;
    }
  }

  #runUp() {
    const { near, far } = this.motionOf(REACH);
    const distance = this.distanceTo(this.target);
    if (distance > far) this.followTarget({ radius: far, run: true });
    else if (distance < near) this.followTarget({ radius: near, run: true });
  }

  // Wrestling

  /** 0x332d60. */
  enterWrestle() {
    super.enterWrestle();
    this.#held = 0;
  }

  /** Whoever is in his hands gets the blow that lifts him up. If he is held himself, he does what all do (0x332d70). */
  updateWrestle(dt) {
    const { owner } = this;
    if (!this.target) {
      this.setState('search');
    } else if (!owner.held) {
      super.updateWrestle(dt);
    } else if (this.stage === 0) {
      if (owner.hold()) this.stage = 1;
    } else if (this.stage === 1) {
      this.#held += dt;
      if (this.#held <= HOLDS.steps) return;
      if (owner.rideAttack(HOLDS.action, HOLDS.clip)) this.stage = 2;
      else this.toIdle();
    } else if (owner.state !== STATE.ride) {
      this.toIdle();
    }
  }
}
