// Eva 01, the player's (0x2fe7a0). How fast she moves and how hard she strikes depends on her sync rate, 0 to 1 and
// above. In some fights some of her clips are others: she carries a fork or a sword, plays the piano, or
// wrestles in another way. Addresses are the original's, SLPM_665.74.

import { cut } from '../clock.mjs';
import { Fighter } from '../fighter.mjs';
import { STATE } from '../states.mjs';

const FIGHTER = 4;
const WOBBLES = 3; // one down, none, one up
const PACE = { knee: 0.5, slowest: 0.1, slope: 0.45 }; // 0x2fe920

/** Files that are not the one with the slot's number, by the word in `<chrmake>` (the `map` functions, body.md 1.3). */
const FILES = {
  vspiano: { 69: 507 },
  bacillus: { 43: 515, 47: 516, 48: 517, 90: 518, 91: 519, 102: 520, 103: 521, 104: 522 },
  otsufinal: { 100: 533, 101: 535, 102: 534, 115: 536 },
  sword: { 100: 523, 102: 524, 105: 525, 106: 526, 107: 527, 108: 528, 116: 510, 117: 511 },
  katsuragi: { 105: 532, 108: 529, 109: 530, 110: 531 },
  bowling: { 67: 503, 68: 504, 69: 505, 70: 506 },
};
/** With the fork in her hands she has no air attacks, and can't hold anything. */
const FORK = { files: { 60: 501, 61: 502, 55: 0, 56: 0, 62: 0 }, none: 80 };
/** How far she stands away from who holds her there, in cm. */
const DISTANCE = { otsufinal: 200, katsuragi: 200 };

export class Eva01 extends Fighter {
  #files;
  #wobble = 0; // steps until the next one
  #wobbles = 0; // how many up, less those down
  #rest = -1; // steps until she heals
  #share = 1; // of her points, in the last step

  /** What is shown, and what counts for everything else. In single floats, because it often stands just at a limit. */
  sync;
  /** What it slowly goes to. */
  syncTarget;
  /** False: `<chrsynchroratestop on>`. It only wobbles. */
  syncRuns = true;
  /** False in cutscenes: her clips have their own speed (0x2f8870). */
  speedFollowsSync;
  /** The variant that the script asked for, or null. */
  variant;

  constructor(world, options) {
    super(world, options);
    this.variant = ['fork', ...Object.keys(FILES)].find((word) => this.words.has(word)) ?? null;
    this.#files = FILES[this.variant] ?? {};
    this.speedFollowsSync = this.set < 10;
  }

  fileOf(slot) {
    if (this.variant === 'fork') return slot >= FORK.none ? 0 : FORK.files[slot] ?? slot;
    return this.#files[slot] ?? slot;
  }

  /** 0x2fe840. */
  setUp() {
    const { world } = this;
    this.sync ??= world.cmn(8) + world.cmn(0xc) * (world.dice.next() / 2 ** 32);
    this.syncTarget ??= this.sync;
    super.setUp();
    this.holdDistance = DISTANCE[this.variant] ?? this.holdDistance;
  }

  /** 0x2fe920. */
  update(dt) {
    super.update(dt);
    const { world, sync } = this;
    this.#learn(dt);
    this.#waver(dt);
    const step = dt * world.cmn(0x20);
    if (sync < this.syncTarget) this.sync = Math.min(cut(sync + step), this.syncTarget);
    else if (sync > this.syncTarget) this.sync = Math.max(cut(sync - step), this.syncTarget);
    if (this.speedFollowsSync) this.clipSpeed = this.#paceAt(sync);
    this.#heal(dt, sync);
  }

  /** It rises by itself, most of all while she wrestles. */
  #learn(dt) {
    const offset = {
      [STATE.idle]: 0x24,
      [STATE.walk]: 0x28,
      [STATE.hold]: this.held?.type >= FIGHTER ? 0x2c : undefined,
    }[this.state];
    if (offset !== undefined) this.addSync(dt * this.world.cmn(offset), this.world.cmn(0));
  }

  /** A little up and down by chance, but never far to one side. */
  #waver(dt) {
    const { world } = this;
    this.#wobble -= dt;
    if (this.#wobble > 0) return;
    this.#wobble += world.cmn(0x10);
    let way = world.dice.below(WOBBLES) - 1;
    if (way === -1 && this.#wobbles <= world.cmn(0x14)) way = 1;
    else if (way === 1 && this.#wobbles >= world.cmn(0x18)) way = -1;
    this.#wobbles += way;
    this.syncTarget = cut(this.syncTarget + way * world.cmn(0x1c));
  }

  /** The jump down at one half is the original's. */
  #paceAt(sync) {
    if (sync < PACE.knee) return PACE.slowest + sync / PACE.slope;
    return 1 + (sync - PACE.knee) / (this.world.cmn(4) - PACE.knee);
  }

  /** Points come back above a sync rate of 1, as long as nobody hurts her. */
  #heal(dt, sync) {
    const { world } = this;
    const share = this.hp / this.hpMax;
    const isWell = share === this.#share && sync >= world.cmn(0x58);
    this.#share = share;
    if (!isWell) {
      this.#rest = -1;
      return;
    }
    if (this.#rest < 0) this.#rest = world.cmn(0x5c);
    this.#rest -= dt;
    if (this.#rest > 0) return;
    this.changeHp(world.cmn(0x60));
    this.#rest = -1;
  }

  damageSync() { return this.sync; }

  chainSync() { return this.sync; }

  speedSync() { return this.sync; }

  /** For the gauge. */
  syncShown() { return this.sync; }

  /** 0x2fecd0. What is above `most` already isn't lowered. */
  addSync(change, most) {
    if (!this.syncRuns) return;
    if (change <= 0) {
      this.syncTarget = Math.max(cut(this.syncTarget + change), 0);
      return;
    }
    const limit = cut(most + cut(this.#wobbles * this.world.cmn(0x1c)));
    this.syncTarget = Math.max(this.syncTarget, Math.min(cut(this.syncTarget + change), limit));
  }

  /** `now`: shown at once too (0x2fecb0). */
  setSync(sync, now = false) {
    this.syncTarget = sync;
    this.#wobbles = 0;
    if (now) this.sync = sync;
  }
}
