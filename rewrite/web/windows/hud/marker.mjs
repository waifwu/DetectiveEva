// The rings around whom the player has locked on to: window 055 (0x305900).
//
// Reads of `fight`: `result`. Of `fight.arena.camera`: `lockTarget`, a character or null, and where it looks.

import { HudScreen } from './hud-screen.mjs';
import { markedPoint, projectPoint } from './numbers.mjs';

export class MarkerScreen extends HudScreen {
  static windows = [55];

  #target = null;
  #marker = null;

  step() {
    if (this.fight.result) return; // decided: it stands still until it goes
    const { camera } = this.fight.arena;
    const target = camera?.lockTarget ?? null;
    if (target !== this.#target) this.#take(target);
    if (!target) return;
    const place = projectPoint(camera, markedPoint(target));
    this.#marker.hidden = place === null;
    if (place) this.#marker.shift = { x: place[0], y: place[1] }; // the rings are drawn around the corner of the window
  }

  /** Every new target gets the rings from their beginning. They go without a clip. */
  #take(target) {
    this.#target = target;
    if (!target) this.#drop();
    else if (this.#marker) this.#marker.open();
    else this.#marker = this.openWindow(55);
  }

  #drop() {
    this.#marker.close();
    this.windows = this.windows.filter((window) => window !== this.#marker);
    this.#marker = null;
  }
}
