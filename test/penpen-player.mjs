// A player for the tests who knows how Penpen is caught in fight 14: he goes slowly after him, stays behind him and
// farther away than he can be heard, and leaps.

import { stickAlong } from './fight-player.mjs';

const BEHIND = 185; // cm from him. From 160 on he hears nobody who goes slowly
const LEAPS = { from: 165, to: 215, turn: 140 * (Math.PI / 180) }; // how far round behind him he has to be
const ARRIVED = 20;
const SLOW = 0.5; // the stick, a little is enough to go

export class PenpenPlayer {
  #arena;
  #shinji;
  #penpen;
  #steps = 0;

  constructor(arena) {
    this.#arena = arena;
    this.#shinji = arena.find(1, -1);
    this.#penpen = arena.find(219, -1);
  }

  /** What `Pad.set` takes, for the next step. */
  next() {
    const [shinji, penpen] = [this.#shinji, this.#penpen];
    this.#steps += 1;
    if (shinji.held === penpen) return {};
    const way = [penpen.position[0] - shinji.position[0], penpen.position[2] - shinji.position[2]];
    const distance = Math.hypot(...way);
    const back = [Math.sin(penpen.yaw), Math.cos(penpen.yaw)];
    const isBehind = (way[0] * -back[0] + way[1] * -back[1]) / distance > -Math.cos(LEAPS.turn);
    if (isBehind && distance > LEAPS.from && distance < LEAPS.to) {
      return { ...this.#slowly(way), ...(this.#steps % 2 ? { l2: 1 } : {}) };
    }
    const goal = [0, 1].map((i) => way[i] + back[i] * BEHIND);
    return Math.hypot(...goal) < ARRIVED ? {} : this.#slowly(goal);
  }

  #slowly(way) {
    const { lx, ly } = stickAlong(this.#arena, way);
    return { lx: lx * SLOW, ly: ly * SLOW };
  }
}
