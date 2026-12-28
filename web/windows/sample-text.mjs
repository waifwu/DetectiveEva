// The text in window 030 that shows how fast text runs and how long it stays (0x2d8340).

import { letterWidth } from '../../engine/letters.mjs';
import { AUTO_DELAY, CHARACTER_DELAY } from '../../engine/story.mjs';
import { t } from '../../engine/translation.mjs';

const TEXT = '初めて見る波形です……\n分析パターン青！！';
/** Text that comes at once stays at least this long, or it would flash up to 30 times a second. */
const NO_FLASHING = 20;

export class SampleText {
  #words = t(TEXT);
  #letter;
  #pause;
  #isEndless;
  #shown = 0;
  #waited = 0;

  /** Begins empty. `isEndless`: false if it comes only once. */
  constructor({ textSpeed, autoPause }, { isEndless = true } = {}) {
    const stays = AUTO_DELAY[autoPause];
    this.#letter = Math.max(CHARACTER_DELAY[textSpeed], 0); // 0 for all at once
    this.#pause = this.#letter ? stays : Math.max(stays, NO_FLASHING);
    this.#isEndless = isEndless;
  }

  /** What is there now. The end of a line counts as a letter. */
  get text() {
    return this.#words.slice(0, this.#shown);
  }

  /** 60 times a second. */
  update() {
    const isWhole = this.#shown === this.#words.length;
    this.#waited += 1;
    if (this.#waited < (isWhole ? this.#pause : this.#letter)) return;
    if (isWhole && !this.#isEndless) return;
    this.#waited = 0;
    if (isWhole) this.#shown = 0;
    else this.#shown = this.#letter ? this.#shown + 1 : this.#words.length;
  }
}
