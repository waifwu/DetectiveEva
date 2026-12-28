// For the tests that compare a fight with the original from its first step on, where the camera has not yet settled.
// `arrange.mjs` lets it settle, and knows only Evas.

import { padAt, parseInput } from '../engine/battle/pad.mjs';
import { turnOfYaw } from '../engine/battle/turns.mjs';
import { begin, step } from './telling.mjs';

const SEED = 5;

/** The program's shared numbers from there on (0x48a07c). */
function rowFrom(x) {
  return () => {
    x = (Math.imul(x, 0x19660d) + 0x3c6ef35f) >>> 0;
    return x;
  };
}

/**
 * Fight `id` with those in `places` where they say, `[x, y, z, yaw]` by number. `minds`: the state by number in which
 * the computer's minds go on. Those in `anew` start again, and those in `idle` have none. `run(input, steps, see)` plays it.
 */
export function beginAt(id, { places, minds = {}, anew = [], idle = [] }) {
  const game = begin(id);
  const { arena } = game;
  for (const [n, [x, y, z, yaw]] of Object.entries(places)) {
    const one = arena.find(Number(n), -1);
    one.setPosition([x, y, z]);
    one.setTurn(turnOfYaw(yaw));
  }
  arena.dice.seed(SEED);
  arena.draw = rowFrom(SEED);
  for (const n of anew) arena.find(n, -1).mind.start();
  for (const n of idle) arena.find(n, -1).mindOff = true;
  for (const [n, state] of Object.entries(minds)) {
    const one = arena.find(Number(n), -1);
    one.mind.stand();
    one.mind.setState(state);
    one.forceIdle();
  }
  return { ...game, run(input, steps, see) {
    const rules = parseInput(input);
    for (let t = 1; t <= steps; t += 1) {
      arena.pad.set(padAt(rules, t));
      arena.draw = rowFrom(SEED + t * 7919); // particles take from it, and in the original not in the same order
      step(game);
      see(t);
    }
  } };
}

/** The steps in which something changes, as `[step, ...values]`. */
export function changesOf(values) {
  const found = [];
  let last = '';
  return { found, note(t) {
    const now = values();
    if (now.join() !== last) found.push([t, ...now]);
    last = now.join();
  } };
}
