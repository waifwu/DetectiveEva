// The gallery of EXTRA: tab 031 and shelf 034 (0x358bd0).

import { describe, isOpen, thumbnailOf } from '../collection.mjs';
import { Enlarged } from '../enlarged.mjs';
import { pagesOf } from '../pages.mjs';
import { BookPage } from './book.mjs';
import { FADE, approach } from './motion.mjs';
import { PictureScreen } from './picture.mjs';

const NOWHERE = -1; // the cursor is on the tabs
const SHELF = { size: 9, columns: 3, firstCell: 109, chapter: 300, number: 301 };
const THUMBNAIL = { width: 147, height: 110 };
const DIM = 0.5; // what isn't chosen

/** `game.extras.gallery` and `game.seen` say what there is. */
export class GalleryPage extends BookPage {
  static windows = [31, 33, 34, 50];
  static tab = { window: 31, label: 'CGギャラリー', gloss: 'Pictures' };

  #game;
  #seen;
  #window;
  #cells;
  #lit;

  constructor({ game }) {
    super(pagesOf(game.extras.gallery, SHELF.size));
    this.#game = game;
    this.#seen = game.seen;
  }

  open() {
    this.#window = this.openWindow(34, { z: 100 });
    super.open();
    this.#lit = NOWHERE;
    this.#cells = this.list.map((entry, i) => ({
      ...THUMBNAIL, node: SHELF.firstCell + i, image: this.#thumbnail(entry), alpha: 0, shade: DIM, fades: true,
    }));
    this.#window.pictures = this.#cells;
    this.choose({
      name: 'Pictures',
      columns: SHELF.columns,
      items: this.#items,
      light: (index) => this.#light(index),
      turn: (step) => this.turn(step),
      pick: (index) => { this.desk.open(new PictureScreen(new Enlarged(this.list[index], this.#game.pictures.get))); },
      cancel: () => this.back(),
    });
    this.#show();
  }

  /** Off the side of the shelf the cursor stays in its row. */
  fill(step) {
    const { index } = this.choice;
    const row = index - (index % SHELF.columns);
    this.choice.change({ items: this.#items, index: step > 0 ? row : row + SHELF.columns - 1 });
    this.#show();
  }

  get #items() {
    return this.list.map((entry, i) => ({
      gloss: describe(entry, this.#seen),
      disabled: !isOpen(entry, this.#seen),
      box: () => this.#window.restBox(SHELF.firstCell + i),
    }));
  }

  #thumbnail(entry) {
    return this.#game.pictures.get(thumbnailOf(entry, this.#seen));
  }

  #show() {
    this.#window.setText(SHELF.number, this.number);
    this.list.forEach((entry, i) => { this.#cells[i].wanted = this.#thumbnail(entry); });
    for (const entry of this.neighbours) this.#thumbnail(entry); // they are there when the page is turned
  }

  /** The light goes over from one picture to the next, but it is there at once when the cursor comes in. */
  #light(index) {
    const isMove = index !== NOWHERE && this.#lit !== NOWHERE;
    this.#lit = index;
    if (!isMove) this.#cells.forEach((cell, i) => { cell.shade = i === index ? 1 : DIM; });
    const entry = this.list[index];
    this.#window.setText(SHELF.chapter, entry && isOpen(entry, this.#seen) ? this.#game.extras.chapters[entry.chapter] : null);
  }

  update() {
    super.update();
    const step = this.desk.calm ? 1 : 1 / FADE;
    this.#cells.forEach((cell, i) => {
      cell.shade = approach(cell.shade, i === this.#lit ? 1 : DIM, step * (1 - DIM));
      // The old one goes before the new one comes (0x353ad0).
      if (cell.image !== cell.wanted) {
        cell.alpha = approach(cell.alpha, 0, step);
        if (cell.alpha === 0) cell.image = cell.wanted;
      } else if (cell.image.ready) cell.alpha = approach(cell.alpha, 1, step);
    });
  }
}
