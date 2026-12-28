// A player for the tests of fights in which one strong enemy has to be beaten: he runs up to him, strikes, and guards
// when a blow comes. Each step he looks at the fight and decides what the controller holds, like the one in `fight-player.mjs`.

import { STATE } from '../engine/battle/states.mjs';
import { stickAlong } from './fight-player.mjs';

const REACH = 135; // cm
const FACES = 0.35; // radians
const BEAT = 12; // steps between two presses
const HELPLESS = [STATE.down, STATE.hold];

/** `next()` gives what `Pad.set` takes. */
export class Striker {
  #arena;
  #enemy;
  #button;
  #guards;
  #steps = 0;

  /** `enemy`: his number, or himself if that can change. `guards`: how near the enemy may be, in cm, before he guards against his blows. */
  constructor(arena, enemy, { button = 'square', guards = 0 } = {}) {
    this.#arena = arena;
    this.#enemy = enemy;
    this.#button = button;
    this.#guards = guards;
  }

  next() {
    const arena = this.#arena;
    const { player } = arena;
    const enemy = typeof this.#enemy === 'number' ? arena.find(this.#enemy, -1) : this.#enemy;
    this.#steps += 1;
    const press = this.#steps % BEAT === 0 ? { [this.#button]: 1 } : {};
    if (!enemy || enemy.death) return {};
    if (HELPLESS.includes(player.state)) return press; // to get up or to get away
    const way = [enemy.position[0] - player.position[0], enemy.position[2] - player.position[2]];
    const distance = Math.hypot(...way);
    const ahead = -(way[0] * Math.sin(player.yaw) + way[1] * Math.cos(player.yaw)) / (distance || 1);
    if (enemy.state === STATE.attack && distance < this.#guards && player.state !== STATE.attack && ahead > 0.5) return { circle: 1 };
    if (distance > REACH || ahead < Math.cos(FACES)) return stickAlong(arena, way);
    return press;
  }
}
