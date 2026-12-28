// A player for the tests of fight 4: he sees which arrow comes next and leans the bow for it.

import { stickAlong } from './fight-player.mjs';

const RING = 282; // an arrow that is further along has been judged
const LEANS = { great: [-1, -0.6, 0.6, 1], good: [-0.6, -1, 1, 0.6], bad: [1, 0.6, -0.6, -1], none: [0, 0, 0, 0] };

/** How far to lean the bow for the next arrow, -1 to 1. `how`: great, good (the right way), bad or none. */
export function leanFor({ arrows }, how = 'great') {
  const next = arrows.find(({ isJudged, x }) => !isJudged && x < RING);
  return next ? LEANS[how][next.lever - 1] : 0;
}

/** Plays on, one step each time, until `happens`, and says how many it took. `how` may change: `(steps) => 'bad'`. */
export function playCello(game, step, happens, { how = () => 'great', walk = () => ({}), most = 12000 } = {}) {
  const { arena, music } = game.battle ?? game.story.battle;
  let steps = 0;
  while (!happens()) {
    if (steps >= most) throw new Error(`plays in vain at ${game.story.location}`);
    arena.pad.set({ rx: leanFor(music, how(steps)), ...walk(steps) });
    step(game);
    steps += 1;
  }
  arena.pad.set({});
  return steps;
}

/** The left stick, towards somebody. */
export function walkTo({ camera, player }, other) {
  const [x, , z] = player.position;
  return stickAlong({ camera }, [other.position[0] - x, other.position[2] - z]);
}
