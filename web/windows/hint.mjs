// A hint: what to do next, in a list (040) under its name. Finding it can take a moment.

import { CHOSEN } from '../../engine/windows.mjs';
import { Screen } from './screen.mjs';

const LIST = 40;
const Z = 470;
const SEARCHING = '考えています……';

/** `game.menus.openHint()` opens it, and closes it again. */
export class HintScreen extends Screen {
  static windows = [LIST];

  #game;
  #list;
  #lines = null;

  constructor({ game }) {
    super();
    this.#game = game;
  }

  get holds() {
    return true;
  }

  get caption() {
    return this.#lines?.join('. ') ?? 'Looking for a hint';
  }

  open() {
    this.#list = this.openWindow(LIST, { z: Z });
    this.#show([SEARCHING]);
    this.#find();
  }

  /** Nothing more comes of it if the screen has been closed, or opened anew in the other language. */
  async #find() {
    const list = this.#list;
    const isWanted = () => this.isOpen && this.#list === list;
    const lines = await this.#game.findHint({ isWanted });
    if (!isWanted()) return;
    this.#lines = lines;
    this.#show(lines);
    this.desk.tell(lines.join('. '));
  }

  #show(lines) {
    this.#list.setList([{ text: 'ヒント', color: CHOSEN }, ...lines]);
  }

  press(key) {
    if (key === 'confirm' || key === 'cancel') this.click();
    return true;
  }

  click() {
    if (this.settled) this.close();
    else this.hurry();
  }
}
