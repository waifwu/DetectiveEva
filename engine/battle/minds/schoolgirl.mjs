// Number 103, the schoolgirl of fight 1: she stays near Rei and strikes at whoever else comes near, on each side with
// the arm that is there (0x321ee0). Addresses are the original's, SLPM_665.74.

import { STATE } from '../states.mjs';
import { ComputerMind } from './computer.mjs';

const REI = 2;
const REACH = 1000; // the line of the table with how far she may be from Rei
const PAUSE = 120; // steps after a blow
const LYING = [STATE.down, STATE.getUp];

/** Techniques, the first with the arm in Rei and the other with her hand (`Schoolgirl.attack`). */
const BLOWS = { left: { arm: 2, inRei: 0, free: 3 }, right: { arm: 4, inRei: 1, free: 2 } };

const sideOf = (angle) => (angle > 0 ? BLOWS.left : BLOWS.right);

export class SchoolgirlMind extends ComputerMind {
  getsUp = true;
  #reach = { near: 0, far: 0 };
  #pause = 0; // steps left

  constructor(owner) {
    super(owner);
    Object.assign(this.states, {
      search: { update: () => this.#search() },
      fight: { update: () => this.#fight(), exit: () => this.stopFacing() },
      walk: {
        enter: () => this.followTarget({ radius: this.#reach.near }),
        update: () => { if (!this.walks) this.setState('fight'); },
        exit: () => this.clear(),
      },
    });
  }

  /** 0x322140. */
  start() {
    super.start();
    this.#reach = this.arena.attacksOf(this.owner.n).get(REACH);
    this.setState('search');
  }

  /** 0x3221f0. */
  think(dt) {
    super.think(dt);
    if (this.#pause > 0) this.#pause -= dt;
  }

  /** 0x322240. */
  #search() {
    const [rei] = this.others(({ n, death }) => n === REI && !death);
    if (!rei) return;
    this.target = rei;
    this.owner.attach(rei);
    this.setState('fight');
  }

  /** 0x3222e0. */
  #fight() {
    const { owner, target } = this;
    if (!target) {
      owner.attach(null);
      this.setState('search');
      return;
    }
    this.faceTarget();
    if (owner.state !== STATE.idle) return;
    if (this.#pause <= 0) this.#strikeAtNearest();
    if (this.distanceTo(target) >= this.#reach.far) this.setState('walk');
  }

  #strikeAtNearest() {
    const near = this.nearestEnemy((one) => !LYING.includes(one.state));
    if (!near) return;
    const { arm, inRei, free } = sideOf(this.angleTo(near));
    const technique = this.owner.stuckBits & arm ? inRei : free;
    if (this.distanceTo(near) < this.motionOf(technique).far) this.startAttack('fight', technique);
  }

  /** 0x322b30. */
  exitAttack() {
    super.exitAttack();
    this.#pause = PAUSE;
  }

  /** Somebody has struck an arm that is in Rei (0x322630). */
  onHitTaken({ attacker, victim }) {
    if (victim === this.owner || this.#pause > 0) return;
    const { arm, inRei } = sideOf(this.angleTo(attacker));
    if (this.owner.stuckBits & arm) this.startAttack('fight', inRei);
  }
}
