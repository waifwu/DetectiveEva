// Number 114, Eva 02 in the hands of the angel: it walks up to Eva 01 and strikes, and steps out of the way when she
// does (0x32a4b0). Addresses are the original's, SLPM_665.74.

import { STATE } from '../states.mjs';
import { ComputerMind } from './computer.mjs';

const EVA01 = 101;
const RADIAN = Math.PI / 180;
const HELPLESS = [STATE.down, STATE.step];
const LYING = [STATE.down, STATE.getUp];

const OPEN = 300; // steps in which it can be caught
const PAUSE = 60; // steps after a blow
const MERCY = 180; // steps from when she falls, in which it leaves her alone
const STRUGGLE = 180; // steps, then it strikes the one who holds it

const FAR = 450; // cm
const NEAR = 300;
const CLOSE = 250;
const CLOSER = 175;
const TOO_CLOSE = 50;
const DANGER = 200; // while she strikes
const STRIKES_WITHIN = 45 * RADIAN;
const AHEAD = 20 * RADIAN;
const BESIDE = 90 * RADIAN;
const WAY = { forward: 0, left: 1, right: 2, back: 3 };

const SAY = { strikes: 59, recovers: 58 }; // it has three cries when it strikes

export class Eva02Mind extends ComputerMind {
  getsUp = true;
  chains = true;
  #open = 0; // steps left
  #pause = 0;
  #mercy = 0;
  #hasFallen = false; // she has, not long ago
  #held = 0; // steps

  constructor(owner) {
    super(owner);
    this.states.fight = { update: (dt) => this.#fight(dt) };
  }

  /** 0x32a6a0. */
  start() {
    super.start();
    this.#findTarget();
    this.setState('fight');
  }

  /** 0x32afb0. */
  toIdle() { this.setState('fight'); }

  #findTarget() {
    this.target = this.others(({ n }) => n === EVA01)[0] ?? null;
  }

  /** From now on it can be caught (0x3112b0). */
  onOpened() { this.#open = OPEN; }

  /** 0x32a730. */
  #fight(dt) {
    const { owner } = this;
    if (!this.target) this.#findTarget();
    const { target } = this;
    if (!target || HELPLESS.includes(owner.state)) return;
    if (owner.state !== STATE.attack && this.#pause > 0) this.#pause -= dt;
    this.#countMercy(dt);
    const distance = this.distanceTo(target);
    if (owner.isOpen) this.#recover(dt);
    else if (owner.state !== STATE.attack) this.#comeNearer(distance);
    if (owner.isOpen || target.state !== STATE.attack || distance >= DANGER) return;
    this.stand();
    this.#evade();
  }

  #countMercy(dt) {
    if (LYING.includes(this.target.state) && !this.#hasFallen) {
      this.#hasFallen = true;
      this.#mercy = MERCY;
    }
    if (!this.#hasFallen) return;
    if (this.#mercy > 0) this.#mercy -= dt;
    else this.#hasFallen = false;
  }

  #recover(dt) {
    const { owner } = this;
    if (owner.state !== STATE.idle) return;
    this.#open -= dt;
    if (this.#open > 0) return;
    owner.isOpen = false;
    this.#cry(SAY.recovers);
  }

  /** At exactly 300 cm it does nothing. */
  #comeNearer(distance) {
    if (distance > FAR) this.followTarget({ radius: FAR, run: true });
    else if (distance > NEAR) this.followTarget({ radius: NEAR });
    else if (distance > CLOSE && distance < NEAR) {
      this.faceTarget();
      if (this.arena.draw() % 5 === 1) this.followTarget({ radius: CLOSER });
    } else if (this.owner.state === STATE.idle && distance > TOO_CLOSE && distance < CLOSE) this.#strike();
  }

  #strike() {
    const { owner, arena } = this;
    this.clear();
    if (Math.abs(this.angleTo(this.target)) >= STRIKES_WITHIN || this.#pause > 0 || this.#hasFallen) {
      this.faceTarget();
      return;
    }
    if (owner.chainWindow > 0) return;
    this.stopFacing();
    const isGranted = owner.attack(arena.draw() % 3 === 1 ? 0 : 1);
    this.#cry(SAY.strikes + (arena.draw() % 3));
    if (isGranted) this.#pause = PAUSE;
  }

  /** Only if nobody speaks (0x311970). */
  #cry(voice) {
    const { fight } = this.arena;
    if (fight && !fight.speaking()) fight.say({ voice, kind: 2 });
  }

  /** Back from a blow straight ahead, else away from her side or, sometimes, past her (0x32ad30). */
  #evade() {
    const { owner } = this;
    const angle = this.angleTo(this.target);
    const size = Math.abs(angle);
    if (size < AHEAD) owner.step(WAY.back, true);
    else if (size > AHEAD && size < BESIDE) {
      const away = angle > 0 ? WAY.right : WAY.left;
      owner.step((this.arena.draw() & 3) === 1 ? WAY.forward : away, true);
    }
  }

  // Being held

  /** 0x32af10. */
  enterWrestle() { this.#held = 0; }

  /** 0x32af20. */
  updateWrestle(dt) {
    const { owner } = this;
    if (!owner.partner) {
      this.toIdle();
      return;
    }
    this.#held += dt;
    if (this.#held >= STRUGGLE) owner.rideAttack(1);
  }
}
