// What all windows over a fight have in common. They take no input, don't hold the story, and rest with the fight.

import { Frame } from '../frame.mjs';
import { Screen } from '../screen.mjs';

/** Put your own steps into `step()`, which is not called while the fight rests. */
export class HudScreen extends Screen {
  #covered = null; // while the options lie over the fight: each window, and whether it was hidden before

  /**
   * `fight`: story.battle. `part`: the entry of `fight.hud` that this window is for, if there is one. `device()` says what
   * the player plays with, one of DEVICES in names.mjs.
   */
  constructor({ fight, part = null, device = () => 'keys' }) {
    super();
    this.fight = fight;
    this.part = part;
    this.device = device;
  }

  get wantsInput() {
    return false;
  }

  /** Most of them are pictures and numbers only. */
  get hasWords() {
    return false;
  }

  /** In the pause and behind a big text everything stands, clips included (hud.md 1). So it does behind our own menus. */
  get rests() {
    return this.fight.paused || this.fight.frozen || this.desk.holds;
  }

  /** The English for what it says now, or null. It comes before the keys, see `hint` of the fight. */
  get gloss() {
    return null;
  }

  update() {
    const { rests } = this;
    for (const window of this.windows) window.rests = rests;
    this.#cover(Boolean(this.desk.find(Frame)));
    if (!rests && this.ready) this.step();
  }

  /** The options take the whole picture, but lie at the same depth as these windows. */
  #cover(covered) {
    if (covered === Boolean(this.#covered)) return;
    if (covered) this.#covered = new Map(this.windows.map((window) => [window, window.hidden]));
    for (const [window, hidden] of this.#covered) window.hidden = covered || hidden;
    if (!covered) this.#covered = null;
  }

  /** 60 times a second, once the files are there. */
  step() {}

  close(options) {
    for (const window of this.windows) window.rests = false;
    this.#covered = null;
    super.close(options);
  }
}
