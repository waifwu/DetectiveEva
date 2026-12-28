// The mind of the pins, number 108 (0x329700): each stands on its node of the way that all go along. Once Eva 01 comes
// near, one of them strikes with a ray, and the way stands still for so long. Addresses are the original's, SLPM_665.74.

import { STATE } from '../states.mjs';
import { turned } from '../turns.mjs';
import { ComputerMind } from './computer.mjs';

const EVA01 = 101;
const RAY = 407;
const ATTACK = 1; // its only line in the table, and that of no clip
const REST = 180; // steps
const AHEAD = [0, 0, -100]; // cm, where the ray comes from
const FIRES = 1; // the value that the clip of the ray gives
const LYING = [STATE.down, STATE.getUp];

export class PinMind extends ComputerMind {
  #rest = 0;
  #ray = null;
  #hasFired = false; // it has turned to her a second time (+0x170)

  states = {
    ...this.states,
    idle: { update: (dt) => this.#wait(dt) },
    attack: { update: () => this.#attack() },
    down: { update: () => { if (!this.owner.down) this.setState('idle'); } },
  };

  get #bowling() { return this.arena.fight?.bowling ?? null; }

  onRemoved(other) {
    super.onRemoved(other);
    if (this.#ray === other) this.#ray = null;
  }

  /** At once, and not by walking. */
  #goAlong() {
    const place = this.#bowling?.placeOf(this.owner.number);
    if (place) this.owner.setPosition(place);
  }

  // 0x329ac0

  #wait(dt) {
    const { owner, arena } = this;
    const bowling = this.#bowling;
    if (!bowling) return;
    if (owner.down) this.setState('down');
    this.#goAlong();
    this.target = arena.present.find((one) => one.n === EVA01 && !one.death && !LYING.includes(one.state)) ?? null;
    this.#rest -= dt;
    if (!this.target || this.#rest > 0) return;
    const { strike } = bowling;
    if (!strike.isOn) {
      if (bowling.isWallBetween || !this.#reaches()) return;
      this.faceTarget();
      strike.by ??= owner;
      strike.isOn = true;
      bowling.halt();
    }
    this.setState('attack');
  }

  #reaches() {
    const { near, far } = this.arena.attacksOf(this.owner.n)?.get(ATTACK) ?? { near: 0, far: 0 };
    const distance = this.distanceTo(this.target);
    return near < distance && distance < far;
  }

  // 0x329d80

  #attack() {
    const { owner } = this;
    const { strike } = this.#bowling;
    const { by } = strike;
    this.#goAlong();
    if (!by) this.#haveRest();
    else if (owner.down) this.#fall(by);
    else if (this.stage === 0) this.#lookThere(by);
    else if (this.stage === 1) this.#begin(by, strike);
    else if (this.stage === 2) this.#waitForRay(by);
    else this.#follow(by);
  }

  #haveRest() {
    this.#rest = REST;
    this.setState('idle');
  }

  /** The one that strikes is hit: then it is over for all. */
  #fall(by) {
    const bowling = this.#bowling;
    if (this.#ray) bowling.strike.hasRay = false;
    this.#dropRay();
    if (by === this.owner) this.#end();
    this.setState('down');
  }

  #end() {
    const { strike } = this.#bowling;
    strike.by = null;
    strike.isOn = false;
    this.#bowling.goOn();
  }

  #lookThere(by) {
    this.#hasFired = false;
    if (by !== this.owner) this.owner.setTurn(by.turn);
    if (!by.mind.faces) this.stage = 1;
  }

  #begin(by, strike) {
    if (by !== this.owner) {
      if (strike.hasRay) this.stage = 2;
      return;
    }
    const { owner, arena } = this;
    owner.selectAttack(ATTACK, 0);
    const [x, y, z] = owner.position;
    this.#ray = arena.makeEffect(RAY, { owner });
    this.#ray.catchUp();
    this.#ray.move({ x, y, z });
    this.#ray.turnLike(owner.turn);
    if (this.#seesWall()) {
      this.#dropRay();
      this.#end();
      this.#haveRest();
      return;
    }
    this.#ray.enqueue({ slot: 1 });
    strike.hasRay = true;
    this.stage = 2;
  }

  /**
   * It is meant to be about a wall before her that the ray meets. But the original asks this of a ray that still lies in
   * the middle of the place, where there always is a wall, and takes for the point where they meet the one at which the
   * last ray that anybody sent came out of a wall (+0x60 of 0x297380): that is the manager's.
   */
  #seesWall() {
    const { wallEnd } = this.#bowling;
    const { position } = this.#ray;
    return wallEnd !== null && Math.hypot(...wallEnd.map((part, i) => part - position[i])) < this.distanceTo(this.target);
  }

  #waitForRay(by) {
    if (!this.#ray) {
      if (by.mind.hasFired) this.stage = 3;
    } else if (this.#ray.signal === FIRES) {
      this.faceTarget();
      this.#hasFired = true;
      this.stage = 3;
    }
  }

  get hasFired() { return this.#hasFired; }

  #follow(by) {
    const { owner } = this;
    if (this.stage === 3) {
      if (by !== owner) owner.setTurn(by.turn);
      if (!by.mind.faces) this.stage = 4;
      if (this.#ray) {
        const [x, y, z] = turned(owner.turn, AHEAD).map((part, i) => part + owner.position[i]);
        this.#ray.move({ x, y, z });
        this.#ray.turnLike(owner.turn);
      }
    }
    if (!this.#ray || this.#ray.player?.current) return;
    this.#dropRay();
    this.#bowling.strike.hasRay = false;
    this.#end();
    this.#haveRest();
  }

  #dropRay() {
    if (this.#ray) this.#ray.gone = true;
    this.#ray = null;
  }
}
