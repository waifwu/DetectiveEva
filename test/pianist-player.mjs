// A player for the tests of fight 3: she kicks the piano until it is low enough, jumps onto it and stamps on it. What is
// left of it in the end carries nobody, and her fists go over it.

import { STATE } from '../engine/battle/states.mjs';
import { stickAlong } from './fight-player.mjs';

const REACH = 175; // cm to its middle, from its longer side
const FACES = 0.35; // radians
const BEAT = 12; // steps between two presses
const LOW = [205, 206]; // stages that she gets onto from the floor

/** `next()` gives what `Pad.set` takes. `stamps`: false only kicks. */
export class PianistPlayer {
  #arena;
  #stamps;
  #button;
  #steps = 0;

  constructor(arena, { stamps = true, button = 'cross' } = {}) {
    this.#arena = arena;
    this.#stamps = stamps;
    this.#button = button;
  }

  next() {
    const { player, fighters } = this.#arena;
    const piano = fighters.find(({ type }) => type === 6);
    this.#steps += 1;
    const presses = this.#steps % BEAT === 0;
    if (!piano || piano.death) return {};
    if (player.state === STATE.down) return presses ? { square: 1 } : {};
    if (player.standsOn === piano) return presses && this.#stamps ? { triangle: 1 } : {};
    const way = [piano.position[0] - player.position[0], piano.position[2] - player.position[2]];
    const distance = Math.hypot(...way);
    const ahead = -(way[0] * Math.sin(player.yaw) + way[1] * Math.cos(player.yaw)) / (distance || 1);
    const along = stickAlong(this.#arena, way);
    if (distance > REACH || ahead < Math.cos(FACES)) return along;
    if (this.#stamps && LOW.includes(piano.n)) return presses ? { ...along, triangle: 1 } : along;
    return presses ? { [this.#button]: 1 } : {};
  }
}
