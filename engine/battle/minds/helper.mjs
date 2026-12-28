// The base of 115, 118 and 119, who help the player: they walk about near the angel, and tell him when he strikes
// them (0x320dc0). Addresses are the original's, SLPM_665.74.

import { AIR_STATE } from '../body.mjs';
import { STATE } from '../states.mjs';
import { ComputerMind } from './computer.mjs';

const ANGEL = 6; // the type
const EVA01 = 101;
const PATIENCE = 3; // blows of the player
const FORGETS = 300; // steps
const BOTH = 3; // a voice and its line
const [REI, ASUKA] = [3, 4]; // who speaks

/** `[speaker, for an even number, for an odd one]`, each `[voice, line]`, numbers of the program's strings. */
const COMPLAINTS = {
  102: [ASUKA, [143, 149], [142, 148]],
  104: [REI, [141, 147], [140, 146]],
};
const SCARED = [[ASUKA, 145, 151], [REI, 144, 150]]; // he is thrown through the air

export class HelperMind extends ComputerMind {
  period = 300; // steps between two things to do
  timer = 0;
  nearDistance = 600; // cm
  actionCount = 5;
  /** The player's Eva. */
  eva = null;
  #blows = 0; // that he gave it
  #forgets = 0; // steps left
  #isThrown = false;

  constructor(owner) {
    super(owner);
    this.states.roam = { enter: () => this.enterRoam(), update: (dt) => this.updateRoam(dt), exit: () => this.exitRoam() };
    this.states.near = { enter: () => this.enterNear(), update: (dt) => this.updateNear(dt), exit: () => this.exitNear() };
  }

  /** 0x321170. */
  start() {
    super.start();
    this.target = this.#findAngel();
    this.setState('roam');
  }

  /** The first one, however far away, and dead or not. */
  #findAngel() { return this.others(({ type }) => type === ANGEL)[0] ?? null; }

  #findEva() { return this.others(({ n }) => n === EVA01)[0] ?? null; }

  /** Whether there is one, now or already (0x321260). */
  findTarget() {
    if (this.target) return true;
    this.target = this.#findAngel();
    this.eva = this.#findEva();
    return this.target !== null;
  }

  /** 0x321350. */
  think(dt) {
    if (this.#forgets > 0) {
      this.#forgets -= dt;
      if (this.#forgets <= 0) this.#blows = 0;
    }
    if (this.eva) this.#watchEva();
    else this.eva = this.#findEva();
    super.think(dt);
  }

  #watchEva() {
    const { state, air } = this.eva;
    if (!this.#isThrown && state === STATE.hurt && air === AIR_STATE.falling) {
      this.#isThrown = true;
      if (this.arena.dice.below(3) !== 1) return;
      const [speaker, voice, line] = SCARED[this.arena.draw() & 1];
      this.say(voice, line, speaker);
    } else if (air === AIR_STATE.ground) this.#isThrown = false;
  }

  say(voice, line, speaker) {
    this.arena.fight?.speech.say({ voice, line, speaker, kind: BOTH });
  }

  /** 0x3218a0. */
  onHitTaken({ attacker }) {
    if (attacker.n !== EVA01) return;
    this.#forgets = FORGETS;
    this.#blows += 1;
    const complaint = COMPLAINTS[this.owner.n];
    if (this.#blows !== PATIENCE || !complaint) return;
    const [speaker, ...ways] = complaint;
    this.say(...ways[this.arena.draw() & 1], speaker);
  }

  // Far from the angel

  enterRoam() { this.timer = this.period; }

  /** 0x3215f0. */
  updateRoam(dt) {
    if (this.findTarget() && this.distanceTo(this.target) < this.nearDistance) {
      this.setState('near');
      return;
    }
    this.timer -= dt;
    if (this.timer <= 0) this.act(this.arena.draw() % this.actionCount);
  }

  exitRoam() {}

  /** 0 runs to the angel, 1 walks there, and the rest is for the classes (0x321720). */
  act(n) {
    if (n > 1) this.otherAction(n);
    else if (this.findTarget()) {
      this.stopFacing();
      this.followTarget({ radius: n === 0 ? this.runsUpTo : this.walksUpTo, run: n === 0 });
    }
    this.acted();
  }

  get runsUpTo() { return 200; }

  get walksUpTo() { return 200; }

  otherAction() {}

  acted() { this.timer = this.period; }

  // Near it

  enterNear() {}

  updateNear() { this.setState('roam'); }

  /** Whatever comes after it, it is always this (0x321b40). */
  exitNear() {
    this.timer = this.period;
    this.setState('roam');
  }
}
