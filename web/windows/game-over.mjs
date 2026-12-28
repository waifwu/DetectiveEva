// GAME OVER: window 056, and below it the ways out. The original has none: any button leads to the title.

import { openList } from './prompts.mjs';
import { Screen } from './screen.mjs';

const LETTERS_Z = 650; // behind the file menu, which opens over it
const MIDDLE = 370; // of the list, below the letters
const WAIT = { usual: 150, calm: 60 }; // steps until the letters are in shape. So long nothing can be picked by mistake

/** Opens when the story has ended badly. */
export class GameOverScreen extends Screen {
  static windows = [56, 40];

  #age = 0;
  #list = null;

  constructor({ game }) {
    super();
    this.game = game;
  }

  open() {
    this.openWindow(56, { z: LETTERS_Z });
    if (!this.#list) return;
    this.#list = null; // it was open before: then nobody has to wait again
    this.#age = WAIT.usual;
  }

  /** The lettering takes six seconds, and nobody has to wait for all of them. */
  get settled() {
    return Boolean(this.#list?.settled);
  }

  update() {
    super.update();
    if (this.#list || !this.ready) return;
    this.#age += 1;
    if (this.#age >= (this.desk.calm ? WAIT.calm : WAIT.usual)) this.#offer();
  }

  hurry() {
    if (this.#list) super.hurry();
  }

  #offer() {
    const { game } = this;
    const ways = [
      { label: 'ロード', gloss: 'Load a save', go: () => game.menus.openFiles('load') },
      { label: 'タイトルに戻る', gloss: 'Back to the title', go: () => game.toTitle() },
    ];
    if (game.canResume()) {
      ways.unshift({ label: '最後の選択肢に戻る', gloss: 'Back to the last choice', go: () => game.resume() });
    }
    const labels = ways.map(({ label }) => label);
    const list = openList(this, { middle: MIDDLE });
    this.#list = list;
    this.choose({
      name: 'Game over',
      items: ways.map(({ label, gloss }, i) => ({ label, gloss, box: () => list.rowBox(i) })),
      light: (index) => list.setList(labels, index),
      pick: (index) => ways[index].go(),
    });
  }
}
