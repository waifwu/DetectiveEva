// A player for the tests of fight 12: he guards while Eva 02 strikes, kicks it now and then until it staggers, takes
// hold of it and strikes its sword, the angel. Each step he looks at the fight and decides what the controller holds,
// like the one in `fight-player.mjs`.

import { STATE } from '../engine/battle/states.mjs';
import { stickAlong } from './fight-player.mjs';

const EVA02 = 105;
const REACH = { kick: 140, hands: 125 }; // cm
const FACES = 0.35; // radians
const BEAT = 14; // steps between two presses
const DANGER = 260; // cm from it while it strikes
const ROUND = { all: 100, open: 20 }; // steps, and how many of them he doesn't guard
const SETTLED = 20; // steps from the catch to the button
const WAITS = [STATE.idle, STATE.walk]; // it would step out of the way

export class SwordPlayer {
  #arena;
  #button;
  #catches;
  #steps = 0;
  #held = 0;

  /** `button`: what he presses once he has caught it. `catches`: false if he only strikes. */
  constructor(arena, { button = 'square', catches = true } = {}) {
    this.#arena = arena;
    this.#button = button;
    this.#catches = catches;
  }

  /** What `Pad.set` takes. */
  next() {
    const { player } = this.#arena;
    const eva = this.#arena.find(EVA02, -1);
    this.#steps += 1;
    if (!eva || eva.death) return {};
    if (player.state === STATE.down) return this.#press('square');
    if (player.held) {
      this.#held += 1;
      return this.#held === SETTLED ? { l2: 1, [this.#button]: 1 } : { l2: 1 };
    }
    this.#held = 0;
    if (player.state === STATE.grab) return { l2: 1 };
    const isCatching = eva.isOpen && this.#catches;
    const way = [eva.position[0] - player.position[0], eva.position[2] - player.position[2]];
    const distance = Math.hypot(...way);
    if (eva.state === STATE.attack && !eva.isOpen && distance < DANGER && player.state !== STATE.attack
      && this.#steps % ROUND.all > ROUND.open) return { circle: 1 };
    const ahead = -(way[0] * Math.sin(player.yaw) + way[1] * Math.cos(player.yaw)) / (distance || 1);
    if (distance > (isCatching ? REACH.hands : REACH.kick) || ahead < Math.cos(FACES)) return stickAlong(this.#arena, way);
    if (isCatching) return eva.state === STATE.idle && player.state === STATE.idle ? { l2: 1 } : {};
    return WAITS.includes(eva.state) && !eva.isOpen ? {} : this.#press('cross');
  }

  #press(button) { return this.#steps % BEAT === 0 ? { [button]: 1 } : {}; }
}
