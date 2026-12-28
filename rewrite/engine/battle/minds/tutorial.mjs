// The player's mind number 7, for the tutorial of fight 2: what she may do grows with each text that has been read, and
// she is sent back from where she has no business yet (0x33a620). Addresses are the original's, SLPM_665.74.

import { PlayerMind } from './player.mjs';

/** What each lesson allows, by the number of the lesson. Wrestling is never forbidden. */
const LESSON = { move: 0, jumpAndGrab: 1, fight: 2, all: 3 };
const NONE = 9; // no technique
/** What the text of each lesson asks for (0x306ce0). */
const TASKS = [['move'], ['jump', 'grab'], ['punch', 'kick', 'dodge'], []];
const FORBIDDEN = 200; // cm around each `ImpossibleMovePoint`
const BACK = 20; // cm from its `ReturnPoint`

const wayFrom = ([x, , z], place) => [x - place[0], 0, z - place[2]];

export class TutorialMind extends PlayerMind {
  /** The last text that has been read, from 0 on. */
  lesson = -1;
  /** The technique that was granted in this step or last, 0 punch, 1 kick, 9 none. */
  lastAttack = NONE;
  /** Those that she hasn't done yet, for the help line. */
  tasks = [];
  #returnsTo = null; // where she is sent

  // For the texts, the conditions and the angel

  allows(lesson) { return lesson <= this.lesson; }

  /** 0x33a7b0. */
  nextStep() {
    this.lesson += 1;
    this.tasks = TASKS[this.lesson];
  }

  /** She walks through everybody meanwhile. */
  get isSentBack() { return this.#returnsTo !== null; }

  // Her mind

  /** 0x33a730. */
  start() {
    super.start();
    const { fight } = this.arena;
    if (fight) fight.tutorial = this;
  }

  /** 0x33a840. */
  think(dt) {
    if (this.allows(LESSON.all)) this.#returnsTo = null;
    else if (this.isSentBack) {
      this.#goBack();
      return;
    } else {
      this.#returnsTo = this.#whereTo();
      if (this.isSentBack) return;
      this.lastAttack = NONE;
    }
    super.think(dt);
  }

  /** 0x33aca0. */
  #whereTo() {
    const { fight } = this.arena;
    const at = (fight?.points('ImpossibleMovePoint') ?? [])
      .findIndex((place) => Math.hypot(...wayFrom(this.owner.position, place)) < FORBIDDEN);
    return fight?.points('ReturnPoint')[at] ?? null;
  }

  /** 0x33ad30. */
  #goBack() {
    const way = wayFrom(this.owner.position, this.#returnsTo);
    const distance = Math.hypot(...way);
    if (distance > 0) this.turnFrom(way);
    this.run(0);
    if (distance <= BACK) this.#returnsTo = null;
  }

  /** The angel's feeler holds whom it strikes (0x33abf0). */
  onHitTaken(hit) {
    super.onHitTaken(hit);
    hit.attacker.catchWithFeeler?.(this.owner);
  }

  // The handlers

  move() { if (this.allows(LESSON.move)) super.move(); }

  getUp() { if (this.allows(LESSON.move)) super.getUp(); }

  jump(pressure) { if (this.allows(LESSON.jumpAndGrab)) super.jump(pressure); }

  grab() { if (this.allows(LESSON.jumpAndGrab)) super.grab(); }

  punch() { if (this.allows(LESSON.fight)) super.punch(); }

  kick() { if (this.allows(LESSON.fight)) super.kick(); }

  airAttack() { return this.allows(LESSON.fight) && super.airAttack(); }

  throwIt() { if (this.allows(LESSON.fight)) super.throwIt(); }

  guard() { return this.allows(LESSON.fight) && super.guard(); }

  special() { if (this.allows(LESSON.fight)) super.special(); }

  step(direction) { return this.allows(LESSON.fight) && super.step(direction); }

  lock(held) { if (this.allows(LESSON.all)) super.lock(held); }

  cower() { if (this.allows(LESSON.all)) super.cower(); }
}
