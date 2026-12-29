// The mind of whoever plays Eva 01 in fight 13, number 8 (0x33bdb0, vtable 0x487800). She only walks, runs and steps
// aside. While the ball sits on her both sticks have to be shaken, and with her foot over it one button out of eight
// has to be pressed. Addresses are the original's, SLPM_665.74.

import { ANSWER } from '../cast/eva01-bacillus.mjs';
import { STATE } from '../states.mjs';
import { PlayerMind } from './player.mjs';

const ANGEL = 6; // the type
const BACILLUS = 217;
const SHAKES = 91; // the slot of the clip in which she does

const BUTTONS = ['l1', 'l2', 'square', 'triangle', 'circle', 'cross', 'r1', 'r2']; // 0x450dc0
const SOUND = { right: 1073, wrong: 1074 };
const ASKED = 60; // steps to press it in
const WRONG = 180; // steps until her foot comes down

const DEAD_ZONE = 0.09; // squared
const STICKS = { first: [24, 0], speed: 3 }; // the pictures of the right and the left one
const RESTS = 24; // steps without a change of direction
const FREE = { rests: 60, solid: 120 };

const STAGE = { begins: 0, chooses: 1, asks: 2, waits: 3, stamps: 4, slips: 5 };

const goesOver = (now, before) => (now > 0 && before <= 0) || (now < 0 && before >= 0);

export class StamperMind extends PlayerMind {
  /** The fight is won: nothing is asked for any more (+0x130). */
  isOff = false;

  #state = 'free';
  #next = null;
  #angel = null;
  #stage = STAGE.begins;
  #timer = ASKED;
  #button = null;

  #turns = 0; // changes of direction
  #last = [-1000, -1000, -1000, -1000]; // where the sticks were, left and right
  #untilRest = 0;
  #rests = false;
  #untilHurt = 0;
  #untilFree = 0; // steps in which she can't do anything
  #wasSatOn = false;
  #untilSolid = 0; // steps until others can touch her again, whoever has let them through her (+0x11c, +0x12f)

  #states = {
    free: { update: (dt) => this.#walkAbout(dt) },
    shakes: { enter: () => this.#startShaking(), update: (dt) => this.#shake(dt) },
    slips: { update: (dt) => this.#slip(dt) },
  };

  /** Only its own states, with the player's step in the first of them. */
  think(dt) {
    if (this.#next) {
      this.#state = this.#next;
      this.#next = null;
      this.#states[this.#state].enter?.();
    }
    this.#states[this.#state].update(dt);
  }

  punch() {}

  kick() {}

  grab() {}

  jump() {}

  getUp() {}

  /** 0x33c190. */
  onHitTaken(hit) {
    if (this.owner.hp > 0 && hit.attacker.n === BACILLUS) this.owner.fall();
    super.onHitTaken(hit);
  }

  // Free, or with her foot over the ball (0x33c200)

  #walkAbout(dt) {
    if (this.isOff) return;
    const { owner, arena } = this;
    this.#angel ??= arena.present.find((one) => one !== owner && one.type === ANGEL) ?? null;
    const angel = this.#angel;
    if (owner.state === STATE.down && angel && owner.isSatOn) {
      owner.getUpWithIt();
      this.#turns = 0;
      this.#next = 'shakes';
      return;
    }
    if (this.#wasSatOn) {
      this.#untilSolid -= dt;
      if (!owner.collides.move && this.#untilSolid <= 0) {
        owner.collides.move = true;
        this.#wasSatOn = false;
      }
    }
    this.#untilFree -= dt;
    if (angel?.mind?.isUnderFoot) {
      this.lock(false);
      this.#playScene(dt, angel);
    } else if (this.#untilFree <= 0) {
      this.#stage = STAGE.begins;
      super.think(dt);
    }
  }

  #playScene(dt, angel) {
    const { owner, arena } = this;
    switch (this.#stage) {
      case STAGE.begins:
        this.#show('Continuation', { isComing: true }); // ours, for the line on the page
        if (!angel.mind.asks) return;
        this.#timer = ASKED;
        owner.liftFoot();
        this.#stage = STAGE.chooses;
        break;
      case STAGE.chooses:
        this.#button = BUTTONS[arena.dice.below(BUTTONS.length)];
        this.#show('Continuation', { button: this.#button, isComing: false });
        this.#stage = STAGE.asks;
        break;
      case STAGE.asks:
        this.#timer -= dt;
        if (this.#timer > -arena.cmn(0x1f0)) this.#readButtons(angel);
        else this.#miss(arena.cmn(0x218));
        break;
      case STAGE.waits:
        if (!angel.mind.isAimedAt) return;
        owner.answer = ANSWER.stamps;
        if (!owner.stamp()) return; // her foot is still on its way up. The original goes on, and then waits for ever (0x33c5cc)
        this.#stage = STAGE.stamps;
        this.#show('Continuation', { button: null });
        break;
      default:
    }
  }

  #readButtons(angel) {
    const { owner, pad } = this;
    if (pad.pressed(this.#button)) {
      this.#stage = STAGE.waits;
      owner.answer = ANSWER.right;
      this.#show('Continuation', { button: null });
      this.#sound(SOUND.right, angel);
    } else if (BUTTONS.some((button) => pad.pressed(button))) {
      this.#miss(WRONG);
      this.#sound(SOUND.wrong, angel);
    }
  }

  /** Too late, or another button. */
  #miss(steps) {
    this.owner.answer = ANSWER.wrong;
    this.#stage = STAGE.slips;
    this.#timer = steps;
    this.#show('Continuation', { button: null });
    this.#next = 'slips';
  }

  /** Her foot comes down beside it (0x33cdb0). */
  #slip(dt) {
    this.#timer -= dt;
    if (this.#timer >= 0) return;
    this.owner.stamp();
    this.#next = 'free';
  }

  #sound(n, { position }) { this.arena.audio?.effect?.({ n, volume: 1, at: [...position] }); }

  // With the ball on her

  /** 0x33c680. */
  #startShaking() {
    this.#untilRest = 0;
    this.#untilHurt = this.arena.cmn(0x234);
    this.#showSticks((_, i) => ({ time: STICKS.first[i] }));
  }

  /** 0x33c6f0. */
  #shake(dt) {
    const { owner, arena, pad } = this;
    if (owner.state !== STATE.idle || !(owner.hp > 0)) return;
    this.#showSticks(({ time }) => ({ isShown: true, time: time + STICKS.speed * dt }));
    this.lock(false);
    const now = [...pad.stick, ...pad.rightStick];
    this.#count(now, dt);
    if (!this.#rests) this.#lean(now);
    this.#last = now;
    if (this.#turns > arena.cmn(0x1d4)) {
      this.#untilFree = FREE.rests;
      this.#wasSatOn = true;
      this.#untilSolid = FREE.solid;
      owner.shakeOff();
      this.#next = 'free';
      this.#showSticks(() => ({ isShown: false }));
      return;
    }
    this.#untilHurt -= dt;
    if (this.#untilHurt > 0) return;
    owner.suffer();
    this.#untilHurt = arena.cmn(0x234);
    if (owner.hp < 1) this.#showSticks(() => ({ isShown: false }));
  }

  /** Whenever a stick comes over to the other side, on each of its axes. */
  #count(now, dt) {
    const before = this.#turns;
    for (const at of [0, 2]) {
      if (!(now[at] ** 2 + now[at + 1] ** 2 > DEAD_ZONE)) continue;
      for (const i of [at, at + 1]) if (goesOver(now[i], this.#last[i])) this.#turns += 1;
    }
    this.#untilRest -= dt;
    if (this.#turns !== before) {
      this.#rests = false;
      this.#untilRest = RESTS;
      this.owner.shake(true);
    } else if (this.#untilRest < 0 && !this.#rests) {
      this.#rests = true;
      this.owner.shake(false);
    }
  }

  /** The stick that is out farther moves her: the clip has no speed of its own. */
  #lean([lx, ly, rx, ry]) {
    const { player } = this.owner;
    const way = Math.hypot(rx, ry) < Math.hypot(lx, ly) ? lx + ly : rx + ry;
    const length = this.owner.lengthOf(SHAKES);
    player.time = Math.min(Math.max(((1.05 - way / 2) / 2) * length, 0), length);
  }

  // The windows

  #show(kind, change) {
    for (const window of this.arena.fight?.hud ?? []) if (window.kind === kind) Object.assign(window, change);
  }

  #showSticks(change) {
    const windows = this.arena.fight?.hud ?? [];
    ['AnalogStick', 'AnalogStick2'].forEach((kind, i) => {
      for (const window of windows) if (window.kind === kind) Object.assign(window, change({ time: 0, ...window }, i));
    });
  }
}
