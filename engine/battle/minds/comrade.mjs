// Number 120, Eva 02 in fight 8: she runs to the nearest angel and strikes it now and then. She doesn't look who
// stands in her way (0x328970). Addresses are the original's, SLPM_665.74.

import { ComputerMind } from './computer.mjs';

const EVA01 = 101;
const ANGEL = 6; // the type
const PAUSE = { least: 180, more: 120 }; // steps between two blows
const CLOSER = 10; // cm more than her blow reaches
const PATIENCE = 3; // the player's third blow is one too many
const FORGETS = 300; // steps
const COMPLAINT = { voices: [152, 153], lines: [154, 155], kind: 3, speaker: 4 };

export class ComradeMind extends ComputerMind {
  getsUp = true;
  #pause = 0;
  #blows = 0;
  #since = 0; // the last of them

  constructor(owner) {
    super(owner);
    this.states.fight = { update: (dt) => this.#fight(dt) };
  }

  /** 0x328ac0. */
  start() {
    super.start();
    this.#lookAround();
    this.#rest();
    this.setState('fight');
  }

  /** 0x328fd0. */
  toIdle() { this.setState('fight'); }

  /** 0x328ce0. */
  targetLost() {}

  #lookAround() { this.target = this.nearestEnemy(({ type, death }) => type === ANGEL && !death); }

  #rest() { this.#pause = PAUSE.least + this.arena.random() * PAUSE.more; }

  /** 0x328c40. */
  onHitTaken({ attacker }) {
    if (attacker.n !== EVA01) return;
    this.#blows += 1;
    this.#since = 0;
    if (this.#blows < PATIENCE) return;
    this.#blows = 0;
    const { voices, lines, ...how } = COMPLAINT;
    const which = this.arena.dice.below(voices.length);
    this.arena.fight?.say({ voice: voices[which], line: lines[which], ...how });
  }

  /** 0x328cf0. */
  #fight(dt) {
    this.#since += dt;
    if (this.#since > FORGETS) this.#blows = 0;
    if (!this.target) this.#lookAround();
    if (!this.target) return;
    const technique = this.arena.dice.below(2);
    const { far } = this.motionOf(technique);
    if (this.distanceTo(this.target) > far) {
      this.followTarget({ radius: far + CLOSER, run: true });
      return;
    }
    this.#pause -= dt;
    if (this.#pause >= 0) return;
    this.owner.attack(technique);
    this.#rest();
  }
}
