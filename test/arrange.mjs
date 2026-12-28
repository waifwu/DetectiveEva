// For the tests that compare a fight with the original: a way to begin it as the original's own code was made to
// begin it.

import { padAt, parseInput } from '../engine/battle/pad.mjs';
import { turnOfYaw } from '../engine/battle/turns.mjs';
import { begin, step } from './telling.mjs';

/**
 * Fight `id` with everybody at the place that `places` gives by number, `[x, y, z, yaw]`, with nothing left of what they
 * did, the dice at their beginning and the same rows of chance as there, the second from `row` on. `minds`: the state
 * by number in which the computer's minds go on. `run(input, steps, see)` plays it.
 */
export function arrange(id, { places, minds, hp = {}, sync = 1, row = 12345 }) {
  const game = begin(id);
  const { arena } = game;
  for (const one of arena.fighters) one.mindOff = true;
  let isWavering = false; // the sync rate: once a second from now on
  arena.dice.below = () => { isWavering = true; return 1; };
  for (let i = 0; i < 100 || !isWavering; i += 1) {
    isWavering = false;
    step(game);
  }
  delete arena.dice.below;
  arena.dice.seed(5);
  // The tool that runs the original draws no picture, and so none of the numbers of particles, which come at the end.
  let isFinishing = false;
  arena.draw = () => {
    if (isFinishing) return 1;
    row = (Math.imul(row, 0x19660d) + 0x3c6ef35f) >>> 0;
    return row;
  };
  const { look, keepTime } = arena;
  arena.look = () => { look.call(arena); isFinishing = true; };
  arena.keepTime = () => { isFinishing = false; keepTime.call(arena); };
  for (const [n, [x, y, z, yaw]] of Object.entries(places)) {
    const one = arena.find(Number(n), -1);
    one.setPosition([x, y, z]);
    one.setTurn(turnOfYaw(yaw));
    one.forceIdle();
    one.slot = 99; // so that idle begins anew
    if (n in hp) one.hp = hp[n];
    if (n in minds) one.mind.setState(minds[n]);
  }
  arena.player.setSync(sync, true);
  for (const one of arena.fighters) one.mindOff = false;
  return { ...game, run(input, steps, see) {
    const rules = parseInput(input);
    for (let t = 1; t <= steps; t += 1) {
      arena.pad.set(padAt(rules, t));
      step(game);
      see(t);
    }
  } };
}
