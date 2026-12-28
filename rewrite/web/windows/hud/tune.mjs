// The music game of fight 4: the rail, window 003, with the arrows 005 on it (0x3428d0) and the words 004 (0x342230).
//
// Reads of `fight.music`, the manager of the music game:
// - `arrows`: `{ lever, x, glows }` of each one on the way. `lever` 1 to 4 from far left to far right, `x` its window's
//   place, which grows by 2.24 a step
// - `words`: `{ judgement, z }`, from the step on in which each is shown: 1 Good, 2 Great!, 3 Bad, 4 Miss. `z` is 1000 for
//   the first and 1.5 less for each one that comes over another. They play by themselves, and may stay in the list

import { HudScreen } from './hud-screen.mjs';

const RAIL = { x: 320, y: -160, z: 1000 };
const ARROW = { y: -160, z: 999, node: 901, clip: 2 };
const WORD = { x: 200, y: -170, node: 100, clip: 1 };

/** Times of the pictures: of an arrow by its lever, of a word by the judgement. */
const LEVERS = { 1: 40, 2: 60, 3: 20, 4: 0 };
const GLOW = 2;
const JUDGEMENTS = { 1: 40, 2: 0, 3: 80, 4: 120 };
const FLASH = { from: 13, to: 50, time: 20 }; // steps in which a word glows (animseq of 004)

export class TuneScreen extends HudScreen {
  static windows = [3, 4, 5];

  #arrows = new Map(); // by entry of the manager's list: the window
  #words = new Map();

  open() {
    this.openWindow(3, RAIL);
  }

  step() {
    const { arrows = [], words = [] } = this.fight.music ?? {};
    this.#follow(this.#arrows, arrows, ({ x }) => this.openWindow(5, { ...ARROW, x, enter: ARROW.clip, idle: null }));
    for (const [{ lever, x, glows }, window] of this.#arrows) {
      window.x = x;
      window.change(ARROW.node, { time: LEVERS[lever] + (glows ? GLOW : 0) });
    }
    this.#follow(this.#words, words, ({ z }) => this.openWindow(4, { ...WORD, z, enter: WORD.clip, idle: null }));
    for (const [{ judgement }, window] of this.#words) {
      const { frame } = window.clip;
      const isLit = frame >= FLASH.from && frame < FLASH.to;
      window.change(WORD.node, { time: JUDGEMENTS[judgement] + (isLit ? FLASH.time : 0) });
      window.hidden = window.settled; // over, but still in the list
    }
  }

  /** Opens a window for every new entry, and closes those whose entry has gone. */
  #follow(windows, entries, open) {
    for (const [entry, window] of windows) {
      if (entries.includes(entry)) continue;
      window.close();
      windows.delete(entry);
      this.windows = this.windows.filter((one) => one !== window);
    }
    for (const entry of entries) if (!windows.has(entry)) windows.set(entry, open(entry));
  }
}
