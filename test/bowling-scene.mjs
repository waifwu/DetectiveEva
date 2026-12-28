// For the tests that compare fights 10, 21 and 11 with the original: a way to begin them as the original's own code
// was made to begin them, with the pins at some place on their way.

import { makeMind } from '../engine/battle/minds/index.mjs';
import { turnOfYaw } from '../engine/battle/turns.mjs';
import { begin, step } from './telling.mjs';

const MINDS = { 101: 5, 303: 108 };
const OBJECT = 3;
const STRIKES = [407, 432]; // the ray and its beginning

/** The program's shared numbers (0x48a07c) from there on. */
function row(x) {
  return () => {
    x = (Math.imul(x, 0x19660d) + 0x3c6ef35f) >>> 0;
    return x;
  };
}

/** From (x, z), looking at (tx, tz), with the hammer in front of her. */
export function lane([x, z], [tx, tz]) {
  const far = Math.hypot(tx - x, tz - z);
  const [dx, dz] = [(tx - x) / far, (tz - z) / far];
  return { 101: [x, 2, z, Math.atan2(-dx, -dz)], 302: [x + dx * 120, 3, z + dz * 120, 0] };
}

/** She takes the hammer, gets ready, turns with the stick for a moment and throws. */
export const throwing = ({ ready = 90, at = 150, turn = 0, turns = 0 } = {}) => (t) => ({
  r2: t >= 5 ? 1 : 0,
  square: t === ready || t === at ? 1 : 0,
  lx: t >= ready + 60 && t < ready + 60 + turns ? turn : 0,
});

/**
 * Fight `id` with the pins at `way`, those in `places` at `[x, y, z, yaw]`, everybody's mind beginning anew, and the
 * dice and each one's row of chance from `seed` on. `run(pad, steps, see)` plays it; `pad(t)` is what `Pad.set` takes.
 */
export function bowlAt(id, { way, seed, places }) {
  const game = begin(id);
  const { arena, bowling } = game.battle;
  const firstOf = (n, k) => Math.imul(k * 256 + n + seed * 7919, 0x9e3779b1) >>> 0;
  Object.assign(bowling.strike, { by: null, isOn: false, hasRay: false });
  for (const one of arena.characters) if (STRIKES.includes(one.n)) one.gone = true;
  bowling.setWay(way);
  for (const one of arena.characters.filter(({ body, type }) => body && type >= OBJECT)) {
    const place = places[one.n] ?? [...one.position, one.yaw];
    one.setPosition(place.slice(0, 3));
    one.setTurn(turnOfYaw(place[3]));
    if (!(one.n in MINDS)) continue;
    one.setMind(makeMind(MINDS[one.n], one));
    one.mindOff = false;
    one.forceIdle();
  }
  arena.player.setSync(0.6, true);
  const counts = {};
  for (const one of arena.characters.filter(({ n }) => n in MINDS)) {
    const { think } = one.mind;
    one.mind.think = function thinkWithItsOwnRow(dt) {
      counts[one.n] = (counts[one.n] ?? 0) + 1;
      arena.draw = row(firstOf(one.n, counts[one.n]));
      return think.call(this, dt);
    };
  }
  arena.dice.seed(seed);
  return { ...game, bowling, run(pad, steps, see) {
    for (let t = 1; t <= steps; t += 1) {
      arena.pad.set(pad(t));
      arena.draw = row(firstOf(0, t));
      step(game);
      see(t);
    }
  } };
}

/** `[pin, step]` for each one that falls, in their order. */
export function fallsOf(bowling) {
  const falls = [];
  return { falls, note(t) {
    bowling.pins.forEach(({ down }, i) => { if (down && !falls.some(([k]) => k === i)) falls.push([i, t]); });
  } };
}
