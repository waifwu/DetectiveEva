// A player for the tests: he looks at the fight and decides each step what the controller holds. Made for fight 1,
// where the arms of the schoolgirl have to be pulled out of Rei.

import { STATE } from '../engine/battle/states.mjs';

const BESIDE = 45; // cm from the line between the two. The wall there stops him anyway
const NEAR_ENOUGH = 25;
const FACES = 0.6; // radians
const PATIENCE = 70; // steps for the clip of grabbing

/** The stick that goes along `way`, `[x, z]` in the world, as the camera sees it now. */
export function stickAlong({ camera }, [x, z]) {
  const { eye, target } = camera.view;
  const yaw = Math.atan2(target[0] - eye[0], target[2] - eye[2]);
  const length = Math.hypot(x, z) || 1;
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  return { lx: (-x * cos + z * sin) / length, ly: (-x * sin - z * cos) / length };
}

/** Pulls the arms out, one after the other. `next()` gives what `Pad.set` takes. */
export class ArmPuller {
  #arena;
  #grabs = 0; // steps since he has taken hold

  constructor(arena) {
    this.#arena = arena;
  }

  next() {
    const { player } = this.#arena;
    const girl = this.#arena.find(213, -1);
    if (!girl?.victim) return {};
    if (player.state === STATE.down) return { square: 1 }; // nobody gets up by himself
    if (this.#grabs > 0) {
      this.#grabs += 1;
      if (player.held || this.#grabs < PATIENCE) return { l2: 1 };
      this.#grabs = 0; // one step without the button
      return {};
    }
    const [from, to] = [girl.position, girl.victim.position];
    const along = [to[0] - from[0], to[2] - from[2]];
    const own = [player.position[0] - from[0], player.position[2] - from[2]];
    const length = Math.hypot(...along);
    const unit = along.map((part) => part / length);
    const side = own[0] * unit[1] - own[1] * unit[0]; // cm beside the line
    const away = Math.sign(side) || 1;
    const goal = [0, 1].map((i) => from[i * 2] + along[i] / 2 + away * BESIDE * [unit[1], -unit[0]][i]);
    const way = [goal[0] - player.position[0], goal[1] - player.position[2]];
    const facing = [-Math.sin(player.yaw), -Math.cos(player.yaw)];
    const turned = -away * (facing[0] * unit[1] - facing[1] * unit[0]); // 1 if he looks straight at the line
    if (Math.hypot(...way) > NEAR_ENOUGH) return stickAlong(this.#arena, way);
    if (turned < Math.cos(FACES)) return stickAlong(this.#arena, [-away * unit[1], away * unit[0]]);
    this.#grabs = 1;
    return { l2: 1 };
  }
}

/** What he holds, as text for `parseInput`: the same steps can be played in the original. */
export function inputText(pads) {
  const round = (value) => Math.round(value * 1e4) / 1e4;
  const nameOf = (name) => (/^[lr][123]$/.test(name) ? name.toUpperCase() : name); // that tool wants it so
  return pads.map((pad, t) => [t, Object.entries(pad).filter(([, value]) => round(value) !== 0)])
    .filter(([, held]) => held.length)
    .map(([t, held]) => `${t} ${held.map(([name, value]) => `${nameOf(name)}=${round(value)}`).join(' ')}\n`).join('');
}
