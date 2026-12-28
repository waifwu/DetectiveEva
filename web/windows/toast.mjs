// A few words at the upper left that go by themselves, such as that a quick save was made. Nothing waits for them, and
// they take no input. Below them the game goes on.

import { PLATE, shapePlate } from './plate.mjs';
import { Screen } from './screen.mjs';

/** Beside the plate with the place (014). */
const PLACE = { x: 156, y: 26, width: 284, height: 32, size: 17 };
const Z = -410; // in front of everything
const STAY = 110; // steps

/** `game.notify(text)` opens it. `text` is Japanese. */
export class Toast extends Screen {
  static windows = [PLATE];

  #text;
  #age = 0;

  constructor(text) {
    super();
    this.#text = text;
  }

  get wantsInput() {
    return false;
  }

  open() {
    shapePlate(this.openWindow(PLATE, { z: Z }), { ...PLACE, text: this.#text });
    if (!this.#age) this.desk.tell(this.#text);
  }

  update() {
    super.update();
    this.#age += 1;
    if (this.#age > STAY) this.close();
  }
}
