// Number 106, the sound angel while the cello plays: unseen it walks about at random, solid it stands and strikes, by
// itself every five seconds and as an answer to every blow (0x325330). Addresses are the original's, SLPM_665.74.

import { STATE } from '../states.mjs';
import { AIR_STATE } from '../body.mjs';
import { ComputerMind } from './computer.mjs';

const NEAR = 50; // cm from a point
const AWAY = 100000; // up to 10 m to each side, in hundredths of a cm
const PLACE = { x: [-341, 400], z: [-575, 427] };
const TECHNIQUE = { around: 0, ahead: 1 };
const FIRST = 120; // steps after it has become solid
const REST = 300; // steps between two attacks
const SECOND = 60;
const LINES = [{ voice: 47, line: 41 }, { voice: 48, line: 42 }].map((say) => ({ ...say, kind: 3, speaker: 3 })); // Rei

export class MusicAngelMind extends ComputerMind {
  getsUp = true;
  #roams = 0; // steps until it walks to another point
  #rests = 0; // steps until it strikes
  #strikes = false;
  #owes = false; // an answer to a blow

  constructor(owner) {
    super(owner);
    Object.assign(this.states, {
      unseen: { enter: () => this.#hide(), update: (dt) => this.#wander(dt) },
      solid: { enter: () => this.stand(), update: (dt) => this.#stand(dt) },
    });
  }

  /** 0x325520. */
  start() {
    super.start();
    this.setState('unseen');
  }

  // Where it goes (0x325560)

  #place() {
    const { arena, owner: { position: [x, y, z] } } = this;
    const beside = (from, [least, most]) => (
      Math.min(Math.max(from + Math.trunc(((arena.draw() % (2 * AWAY)) - AWAY) / 100), least), most));
    const toX = beside(x, PLACE.x);
    return [toX, y, beside(z, PLACE.z)];
  }

  #setOff() { this.addPoint(this.#place(), { radius: NEAR }); }

  /** 2 to 5. */
  #pause() { return (this.arena.draw() & 3) + 2; }

  // Unseen

  /** The first pause is one of steps and not of seconds (0x325700). */
  #hide() {
    this.#setOff();
    this.#roams = this.#pause();
  }

  /** 0x325800. */
  #wander(dt) {
    if (!this.owner.dissolved) {
      this.#rests = FIRST;
      this.setState('solid');
      return;
    }
    if (this.target) this.faceTarget();
    if (this.walks) return;
    this.target ??= this.arena.player;
    if (!this.target || this.target.death) return;
    this.#roams -= dt;
    if (this.#roams < 0) this.#roam();
  }

  #roam() {
    this.#setOff();
    this.#roams = this.#pause() * SECOND;
  }

  // Solid. If that comes about before it has ended its first walk, it knows nobody yet, and doesn't turn to anybody

  /** 0x325a00. */
  #stand(dt) {
    const { owner } = this;
    if (owner.dissolved) {
      this.#rests = 0;
      this.setState('unseen');
      return;
    }
    if (owner.state !== STATE.attack) this.#strikes = false;
    if (this.#strikes) return;
    if (this.#owes) {
      if (this.#strike(TECHNIQUE.around)) this.#owes = false;
      return;
    }
    if (this.target) this.faceTarget();
    this.#rests -= dt;
    if (this.#rests < 0 && this.#strikeAhead()) return;
    this.#roams -= dt;
    this.#roamOn();
  }

  #strikeAhead() {
    this.clear();
    if (this.target) this.faceTarget();
    if (!this.#strike(TECHNIQUE.ahead)) return false;
    this.arena.fight?.say(LINES[this.arena.draw() & 1]);
    return true;
  }

  /** 0x325c30. */
  #strike(technique) {
    if (this.owner.air === AIR_STATE.falling || !this.owner.attack(technique)) return false;
    this.#rests = REST;
    this.#strikes = true;
    return true;
  }

  /** 0x325ca0. */
  #roamOn() {
    if (this.owner.air === AIR_STATE.falling || this.walks) return;
    if (this.target) this.faceTarget();
    if (!(this.#roams > 0)) this.#roam();
  }

  /** Whatever came of the blow (0x325bc0). */
  onHitTaken({ attacker }) {
    this.stand();
    this.faceCharacter(attacker);
    if (!this.#strike(TECHNIQUE.around)) this.#owes = true;
  }
}
