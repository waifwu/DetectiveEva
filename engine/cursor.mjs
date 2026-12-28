// The cursor in the game's menus, and how it moves while a key is held.

const REPEAT_AFTER = 60;
const REPEAT_EVERY = 10;

/**
 * The cursor of a list or a row of buttons, moved by two keys. A key steps at once, again when it was held for a second,
 * then six times a second (0x34ffd0). For a grid take two of them.
 *
 * - `wrap`: goes round at the ends, or stops there
 * - `repeat`: whether holding a key does anything
 */
export class Cursor {
  #due = 0;
  #held = 0;
  #frames = 0;

  /** Where the last step went, or wanted to go: -1 or 1. */
  heading = 0;

  constructor({ count, index = 0, wrap = true, repeat = true }) {
    Object.assign(this, { count, index, wrap, repeat });
  }

  /** A key goes down: `step` is -1 or 1. The browser's own repeats do no harm. */
  press(step) {
    if (step === this.#held) return;
    this.#due = step;
    this.#held = step;
    this.#frames = 0;
  }

  release(step) {
    if (step === this.#held) this.#held = 0;
  }

  /**
   * One frame. Gives `'moved'`, `'end'` if it was stopped by an end (a list with pages turns the page then, and `heading`
   * says where to), or null. While `active` is false nothing moves, and new presses are forgotten.
   */
  update(active = true) {
    const step = this.#step();
    if (!step || !active || this.count < 1) return null;
    this.heading = step;
    const next = this.index + step;
    const inside = next >= 0 && next < this.count;
    if (!inside && !this.wrap) return 'end';
    if (this.count === 1) return null;
    this.index = inside ? next : (next + this.count) % this.count;
    return 'moved';
  }

  #step() {
    const step = this.#due;
    this.#due = 0;
    if (step) return step;
    if (!this.#held || !this.repeat) return 0;
    this.#frames += 1;
    const late = this.#frames - REPEAT_AFTER;
    return late >= 0 && late % REPEAT_EVERY === 0 ? this.#held : 0;
  }
}
