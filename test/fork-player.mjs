// A player for the tests of fights 5 and 6: he goes to where the angel is, strikes the fork on the knee beside it and
// leaves the blows to Eva 00. He knows where it is, as if he had used the large wave.

import { STATE } from '../engine/battle/states.mjs';
import { turnOfYaw } from '../engine/battle/turns.mjs';
import { stickAlong } from './fight-player.mjs';
import { SECOND, step, until } from './telling.mjs';

const FAR = 600; // cm to an angel that can be seen: it strikes whoever is near
const NEAR = 300; // cm to one that can't
const TURN = 300; // steps for one attempt to come nearer, then a little to the side: a wall is in the way

export class ForkPlayer {
  #arena;
  #beat = 0;
  #walks = 0;
  #button;

  /** `button`: 'square' only knocks on buildings. */
  constructor(arena, { button = 'cross' } = {}) {
    this.#arena = arena;
    this.#button = button;
  }

  /** What `Pad.set` takes. */
  next() {
    const { player } = this.#arena;
    const angel = this.#arena.find(214, -1);
    this.#beat = 1 - this.#beat;
    if (this.#arena.fight.frozen) return { circle: this.#beat };
    if (player.state === STATE.down) return { square: this.#beat };
    if (player.state === STATE.attack) return {};
    const way = [0, 2].map((axis) => angel.position[axis] - player.position[axis]);
    const distance = Math.hypot(...way);
    if (!angel.away) return distance < FAR ? stickAlong(this.#arena, way.map((part) => -part)) : {};
    if (distance < NEAR) {
      this.#walks = 0;
      return { [this.#button]: this.#beat };
    }
    this.#walks += 1;
    const aside = this.#walks % (2 * TURN) > TURN ? 1 : 0;
    return stickAlong(this.#arena, [way[0] + aside * way[1], way[1] - aside * way[0]]);
  }
}

/** Lets him have the controller until the fight is decided, and counts the steps. */
export function playFork(game, options) {
  const { battle } = game.story;
  const player = new ForkPlayer(battle.arena, options);
  return until(game, () => {
    if (battle.phase === 'fight') battle.arena.pad.set(player.next());
    return battle.phase === 'end';
  }, 600 * SECOND);
}

/** Puts somebody at `place`, where he looks along -z. */
export function put(one, place) {
  one.setPosition(place);
  one.setTurn(turnOfYaw(0));
}

/**
 * The first 19 steps as the original was measured: the dice set, and the angel, whose mind rests for three of them,
 * about to look for the first point of its way. `acts` has what else is done, by the step after which it is.
 */
export function measured(game, seed, acts = {}) {
  const { arena } = game;
  const angel = arena.find(214, -1);
  angel.mind.clear();
  angel.mind.stopFacing();
  angel.mind.setState('wander');
  angel.forceIdle();
  angel.mindOff = true;
  arena.dice.seed(seed);
  let x = seed;
  arena.draw = () => { x = (Math.imul(x, 0x19660d) + 0x3c6ef35f) >>> 0; return x; };
  for (let t = 1; t <= 19; t += 1) {
    step(game);
    if (t === 3) angel.mindOff = false;
    acts[t]?.();
  }
}
