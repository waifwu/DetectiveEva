// For the tests of the fights against the Otsugouki: a player who guards while it strikes and kicks it in between.

import { STATE } from '../engine/battle/states.mjs';
import { stickAlong } from './fight-player.mjs';

const REACH = 150; // cm, of a kick
const DANGER = 300; // cm from it while it strikes
const AHEAD = 0.9; // cosine
const LIES = [STATE.down, STATE.getUp, STATE.dying];

/** Each step he looks at the fight and decides what the controller holds. `next()` gives what `Pad.set` takes. */
export class OtsuPlayer {
  #arena;
  #foe;
  #guards;
  #beat = 0;

  constructor(arena, foe, { guards = true } = {}) {
    this.#arena = arena;
    this.#foe = foe;
    this.#guards = guards;
  }

  next() {
    this.#beat = 1 - this.#beat;
    const { player } = this.#arena;
    const foe = this.#arena.find(this.#foe, -1);
    if (!player || !foe) return {};
    if (player.state === STATE.down) return this.#beat ? { square: 1 } : {};
    const way = [0, 2].map((i) => foe.position[i] - player.position[i]);
    const distance = Math.hypot(...way);
    if (this.#guards && foe.state === STATE.attack && distance < DANGER && player.state !== STATE.attack) return { circle: 1 };
    const ahead = -(way[0] * Math.sin(player.yaw) + way[1] * Math.cos(player.yaw)) / (distance || 1);
    if (distance > REACH || ahead < AHEAD) return stickAlong(this.#arena, way);
    return this.#beat && !LIES.includes(foe.state) ? { cross: 1 } : {};
  }
}
