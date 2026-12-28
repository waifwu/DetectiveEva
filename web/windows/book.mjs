// A page of EXTRA that is itself made of pages: the shelves of the gallery, and the lists of tunes.

import { widen } from '../../engine/digits.mjs';
import { goRound } from '../pages.mjs';
import { Arrows } from './arrows.mjs';
import { SOUNDS } from './choice.mjs';
import { Page } from './frame.mjs';

const ARROWS = { window: 50, z: -100, stay: 15, names: ['Previous page', 'Next page'] }; // 0x359800

/**
 * Left and right, off the side of the page, turn it, and so do the arrows. `pages` is a list of what is on each. A class
 * made from it has `fill(step)`.
 */
export class BookPage extends Page {
  #pages;
  #at = 0;
  #arrows;

  constructor(pages) {
    super();
    this.#pages = pages;
  }

  /** What is on the page now. */
  get list() {
    return this.#pages[this.#at];
  }

  /** For the text area of the page number (0x358800). */
  get number() {
    return widen(`${this.#at + 1}/${this.#pages.length}`);
  }

  /** What is on the pages before and after this one. */
  get neighbours() {
    return [-1, 1].flatMap((step) => this.#pages[goRound(this.#at, step, this.#pages.length)]);
  }

  /** Every time its tab is chosen it starts at the first page, if not `at` another. */
  open(at = 0) {
    this.#at = at;
    const { window, z, stay, names } = ARROWS;
    this.#arrows = this.addButtons(new Arrows(this, { stay, turn: (step) => this.turn(step) }));
    this.#arrows.open(window, { z, names });
  }

  turn(step) {
    this.#at = goRound(this.#at, step, this.#pages.length);
    this.#arrows.light(step);
    this.desk.play(SOUNDS.move);
    this.fill(step);
  }
}
