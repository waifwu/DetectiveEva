// A gamepad in the story and in all menus, also in those over a fight. The fight itself reads it by itself, see pad.mjs. What
// its buttons do stands in pad-bindings.mjs, and here it is done like the keys of the keyboard, see input.mjs.

import { actionOn } from './pad-bindings.mjs';

/** What the buttons do in the menus over a fight. The rest belongs to the story. */
const OVER_FIGHTS = new Set(['confirm', 'cancel', 'help']);

export class MenuPad {
  #game;
  #on;
  #held = new Set();
  #pressed = new Map(); // what each button that is down has been taken for

  /** `press(action)` and `release(action)` get the names of the story's actions, or 'up', 'down', 'left' and 'right'. */
  constructor(game, { press, release }) {
    this.#game = game;
    this.#on = { press, release };
  }

  /** Once for every picture. What is held from a fight, or from the menu before, doesn't count anew. */
  step() {
    const { pad } = this.#game;
    const before = this.#held;
    const now = pad.held();
    this.#held = now;
    for (const one of before) if (!now.has(one)) this.#release(one);
    for (const one of now) if (!before.has(one)) this.#press(one);
  }

  #press(one) {
    const game = this.#game;
    const { pad, story } = game;
    if (pad.asks && typeof one === 'number') {
      pad.spend(one);
      pad.asks(one);
      return;
    }
    const action = this.#nameOf(one);
    if (game.isFighting) {
      if (!story.battle.frozen || action !== 'confirm') return;
      pad.spend(one); // or it would strike a blow as well
      pad.tap('circle'); // takes the big text away
    } else if (action) {
      if (story?.battle && typeof one === 'number') pad.spend(one);
      this.#pressed.set(one, action);
      this.#on.press(action);
    }
  }

  #release(one) {
    if (this.#pressed.has(one)) this.#on.release(this.#pressed.get(one));
    this.#pressed.delete(one);
  }

  #nameOf(one) {
    if (typeof one === 'string') return one;
    const action = actionOn('story', one);
    if (!this.#game.story?.battle) return action;
    if (actionOn('fight', one) === 'pause') return 'pause';
    return OVER_FIGHTS.has(action) ? action : null;
  }
}
