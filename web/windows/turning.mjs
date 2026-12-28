// Screens with pages that push each other out of the picture: the evidence and the questioning (0x2d1780).

import { Arrows } from './arrows.mjs';
import { SOUNDS } from './choice.mjs';
import { Screen } from './screen.mjs';

/** By step to the right or left: the clips with which a page comes and the one before goes. */
const TURNS = new Map([[-1, { enter: 5, leave: 6 }], [1, { enter: 4, leave: 7 }]]);

/**
 * Pages are turned with left and right, or with the arrows at the sides of the picture. A class made from it has:
 *
 * - `openPage(step)`: opens the page after or before, with `nextWindow` for each of its windows
 * - `turn: (step) => this.turnByKey(step)` in what it gives to `choose`
 */
export class TurningScreen extends Screen {
  #arrows = null;
  #isMoving = false;
  #hasTurned = false; // since the key went down

  /** `names` is the English help, `[before, after]`. */
  openArrows(n, z, names) {
    this.#arrows ??= this.addButtons(new Arrows(this, { turn: (step) => this.turn(step) }));
    this.#arrows.open(n, { z, names });
  }

  closeArrows() {
    this.#arrows?.close();
  }

  /** Opens a window for a page. The one of the page before goes, to the side for a step of 1 or -1. */
  nextWindow(old, n, z, step) {
    const { enter, leave } = TURNS.get(step) ?? {};
    old?.close({ leave });
    this.windows = this.windows.filter(({ gone }) => !gone);
    this.#isMoving = true;
    return this.openWindow(n, { z, enter });
  }

  turn(step) {
    this.desk.play(SOUNDS.move);
    this.#arrows.light(step);
    this.openPage(step);
  }

  /** One page for each press, however long the key is held. */
  turnByKey(step) {
    if (this.#hasTurned || !this.#arrows?.isOpen) return;
    this.#hasTurned = true;
    this.turn(step);
  }

  press(key) {
    if (key === 'left' || key === 'right') this.#hasTurned = false;
    return super.press(key);
  }

  close(how) {
    super.close(how);
    this.#arrows = null; // it may be opened again
  }

  update() {
    super.update();
    if (!this.isOpen || !this.#isMoving || !this.settled) return;
    this.#isMoving = false;
    this.choice.change(); // now the page takes the light
  }
}
