// A player for fight 13: goes to the ball, presses the button that is shown, and shakes both sticks when it sits on her.
// The page's own drivers use it too.
import { stickAlong } from './fight-player.mjs';

const EVA01 = 101;
const BACILLUS = 217;
const NAMES = ['l1', 'l2', 'square', 'triangle', 'circle', 'cross', 'r1', 'r2'];

export class BacillusPlayer {
  #arena;
  #options;
  #asked = 0; // steps since the button has been there
  #t = 0;

  /** `delay`: steps until it presses. `answers`: false presses another one. `shakes`: steps from side to side and back, 0 for not at all. `goes`: false waits for the ball. */
  constructor(arena, { delay = 15, answers = true, shakes = 8, goes = true } = {}) {
    this.#arena = arena;
    this.#options = { delay, answers, shakes, goes };
  }

  /** What the pad holds in this step. */
  next() {
    this.#t += 1;
    const [own, ball] = [EVA01, BACILLUS].map((n) => this.#arena.find(n, -1));
    if (!own || !ball) return {};
    if (ball.mind.isUnderFoot) return this.#stamp();
    this.#asked = 0;
    if (own.isSatOn || own.answer) return this.#shake();
    return this.#options.goes ? stickAlong(this.#arena, [ball.position[0] - own.position[0], ball.position[2] - own.position[2]]) : {};
  }

  #stamp() {
    const button = this.#arena.fight.hud.find(({ kind }) => kind === 'Continuation')?.button;
    if (!button) return {};
    this.#asked += 1;
    const { delay, answers } = this.#options;
    if (this.#asked < delay) return {};
    return { [answers ? button : NAMES[(NAMES.indexOf(button) + 1) % NAMES.length]]: 1 };
  }

  #shake() {
    const { shakes } = this.#options;
    if (!shakes) return {};
    const side = this.#t % shakes < shakes / 2 ? 1 : -1;
    return { lx: side, ly: side, rx: side, ry: side };
  }
}
