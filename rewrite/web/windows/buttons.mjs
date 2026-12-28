// More to click beside a screen's `choice`, which its cursor doesn't reach because keys of their own do the same: arrows
// that turn pages, a mark to read on, the words of a setting, a sample to hear.

import { GUARD } from './choice.mjs';

/**
 * A screen takes them in with `addButtons` and does the rest by itself.
 *
 * - `name`: of the group, for screen readers
 * - `list()`: `{ id, label, gloss, box, pressed, go() }` for each of them, asked for again after `change()`. `go` is
 *   what a click does
 * - `onpoint(item)`: the mouse, a finger or the Tab key got there
 */
export class Buttons {
  #screen;
  #name;
  #list;
  #onpoint;
  #spots;
  #items = [];
  #pointed = null; // the id of the one under the mouse or with the focus
  #age = 0;
  #isShown = false;
  #isStale = false;

  constructor(screen, { name, list, onpoint = () => {} }) {
    this.#screen = screen;
    this.#name = name;
    this.#list = list;
    this.#onpoint = onpoint;
    this.#spots = screen.desk.openSpots({
      onpoint: (id, item) => this.#point(id, item),
      onleave: () => { this.#pointed = null; },
      onpick: (id, item) => this.#pick(id, item),
    });
  }

  #point(id, item) {
    this.#pointed = id;
    this.#onpoint(item);
  }

  #pick(id, item) {
    if (!this.#screen.settled) {
      this.#screen.hurry();
      return;
    }
    if (!this.#screen.active) this.#screen.enter();
    this.#point(id, item);
    this.#pointed = null; // the help is for the page again, for a finger leaves no other sign
    item.go();
  }

  get pointed() {
    return this.#pointed;
  }

  /** The id of the one that the keyboard is on, or null. It stays there after a press, when none is `pointed`. */
  get focusedId() {
    return this.#spots.focusedId ?? null;
  }

  /** The English help for the one under the mouse or with the focus, or null. */
  get hint() {
    return this.#items.find(({ id }) => id === this.#pointed)?.gloss ?? null;
  }

  /** Something about them is different now. */
  change() {
    this.#isStale = true;
  }

  /** They come once the windows are in their places, and stay while a page turns. */
  update() {
    const { ready, reachable, settled, desk } = this.#screen;
    if (ready) this.#age += 1;
    const isThere = this.#isShown || (settled && this.#age >= GUARD);
    if (!isThere || !reachable || desk.hidden) this.hide();
    else if (this.#isStale || !this.#isShown) {
      this.#items = this.#list();
      this.#spots.show(this.#items, { name: this.#name });
      this.#isShown = true;
      this.#isStale = false;
    }
  }

  hide() {
    if (this.#isShown) this.#spots.hide();
    this.#isShown = false;
    this.#pointed = null;
  }
}
