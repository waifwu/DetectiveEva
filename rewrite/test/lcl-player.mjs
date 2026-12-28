// A player for the tests of fight 15. Kaworu sees most blows coming and slips aside, but not while he strikes himself:
// so this one keeps near him and strikes just then, because his own blow is the faster one. Each step he looks at the
// fight and decides what the controller holds, like the one in `fight-player.mjs`.

import { STATE } from '../engine/battle/states.mjs';
import { stickAlong } from './fight-player.mjs';

const KAWORU = 4;
const NEAR = 100; // cm
const REACH = 140;
const FACES = 0.3; // radians
const IN_TIME = 8; // frames of Kaworu's blow

export class LclPlayer {
  #arena;
  #steps = 0;

  constructor(arena) {
    this.#arena = arena;
  }

  /** What `Pad.set` takes. */
  next() {
    const { player } = this.#arena;
    const kaworu = this.#arena.find(KAWORU, -1);
    this.#steps += 1;
    if (!kaworu || kaworu.death || !player) return {};
    const way = [kaworu.position[0] - player.position[0], kaworu.position[2] - player.position[2]];
    const distance = Math.hypot(...way);
    const ahead = -(way[0] * Math.sin(player.yaw) + way[1] * Math.cos(player.yaw)) / (distance || 1);
    if (kaworu.state === STATE.attack && kaworu.clip.frame < IN_TIME && distance < REACH) {
      return this.#steps % 2 ? { l1: 1, square: 1 } : { l1: 1 };
    }
    if (distance < NEAR && ahead > Math.cos(FACES)) return { l1: 1 };
    return { l1: 1, ...stickAlong(this.#arena, way) };
  }
}
