// The two arrows that turn pages: windows 017, 049, 050 and 051, which differ only in their places. In the original they
// show what the keys do, and one lights up when a page is turned. Here they can be clicked, too, and light up under the
// mouse and for the keyboard.

import { Buttons } from './buttons.mjs';

const SIDES = [
  { step: -1, node: 100, label: '前へ' },
  { step: 1, node: 101, label: '次へ' },
];
const SWELL = 1.35; // how big they get in the idle clip
const EDGE = 2; // pixels free at the side of the picture

/** The place an arrow takes when it is biggest. */
function boxOf(window, node) {
  const [left, top, right, bottom] = window.restBox(node);
  const [x, y] = [(left + right) / 2, (top + bottom) / 2];
  const [width, height] = [(right - left) * SWELL, (bottom - top) * SWELL];
  return [Math.max(EDGE, x - width / 2), y - height / 2, Math.min(640 - EDGE, x + width / 2), y + height / 2];
}

/**
 * `open` them, and tell them with `light` that a page is turned.
 *
 * - `turn(step)`: what a click does, -1 or 1
 * - `has(step)`: whether there is a page on that side. Say `change()` if that is different now
 * - `stay`: how many steps the light stays on after the page has come
 */
export class Arrows extends Buttons {
  #screen;
  #turn;
  #has;
  #stay;
  #window = null;
  #names = [];
  #lit = null; // the step of the page that is turned
  #left = 0; // steps until its light goes out

  constructor(screen, { turn, has = () => true, stay = 0 }) {
    super(screen, { name: 'Pages', list: () => this.#list() });
    this.#screen = screen;
    this.#turn = turn;
    this.#has = has;
    this.#stay = stay;
  }

  /** `names`: the English help, `[before, after]`. If they are open already, only that changes. */
  open(n, { z, names }) {
    this.#window ??= this.#screen.openWindow(n, { z });
    if (this.#names.join() !== names.join()) this.change();
    this.#names = names;
    return this.#window;
  }

  /** They go at once, as in the original (0x2d1780). */
  close() {
    if (!this.#window) return;
    this.#window.instant = true;
    this.#window.close();
    this.#window = null;
    this.change();
  }

  get isOpen() {
    return this.#window !== null;
  }

  light(step) {
    this.#lit = step;
    this.#left = this.#stay;
  }

  #list() {
    if (!this.#window) return [];
    return SIDES.filter(({ step }) => this.#has(step)).map(({ step, node, label }) => ({
      id: step, label, gloss: this.#names[step < 0 ? 0 : 1], box: boxOf(this.#window, node),
      go: () => this.#turn(step),
    }));
  }

  update() {
    super.update();
    if (!this.#window) return;
    this.#window.hiddenNodes = new Set(SIDES.filter(({ step }) => !this.#has(step)).map(({ node }) => node));
    if (this.#screen.settled) {
      if (this.#left <= 0) this.#lit = null;
      this.#left -= 1;
    }
    const lit = this.#lit ?? this.pointed ?? this.focusedId;
    this.#window.lit = new Set(SIDES.filter(({ step }) => step === lit).map(({ node }) => node));
  }
}
