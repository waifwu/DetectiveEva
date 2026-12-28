// The pause menu. The original's, window 012, has three lines painted into its picture: back to the game, on to the next
// choice, back to the title. Ours has everything that can be done besides, so it is one of the game's lists (040), which
// grow with their lines, under the word PAUSE from the pause of the fights (058). At the lower edge stand small plates for
// what has a key of its own besides.

import { CHOSEN } from '../../engine/windows.mjs';
import { pauseWays, quickWays } from '../pause-ways.mjs';
import { PLATE, colorPlate, shapePlate } from './plate.mjs';
import { soundCursor } from './choice.mjs';
import { Screen } from './screen.mjs';

const LIST = 40;
const WORD = 58;
const Z = { list: 500, shade: 510 }; // in front of everything that the story opens
/** Smaller than the other lists, so that all nine lines end above the commands of the story (015). */
const SCALE = 0.78;
/** The heights of their middles in the files, and here: the word ends under the plate with the place (014). */
const MIDDLES = { list: { file: 204, here: 209 }, word: { file: 222, here: 58 } };
const SHADE = { image: null, x: 320, y: 240, width: 640, height: 480, alpha: 0.45 };
/** Lines that can't be picked now, without and with the cursor. */
const DULL = [0.56, 0.6, 0.57];
const DULL_CHOSEN = [0.52, 0.64, 0.3];
const WHITE = [1, 1, 1];
/** The plates, by their middles. `reach` is half the height that can be clicked. */
const ROW = { width: 142, gap: 8, y: 457, height: 32, size: 16, reach: 21 };

/** `game.menus.openPause()` opens it, and closes it again. What is picked in it opens over it, and leads back here. */
export class PauseMenu extends Screen {
  static windows = [LIST, WORD, PLATE];

  constructor({ game }) {
    super();
    this.game = game;
  }

  get holds() {
    return true;
  }

  open() {
    const lines = pauseWays(this.game);
    const quick = quickWays(this.game);
    const ways = [...lines, ...quick];
    this.openWindow(null, { z: Z.shade }).pictures = [SHADE];
    this.#openSmall(WORD, MIDDLES.word);
    const list = this.#openSmall(LIST, MIDDLES.list);
    const plates = this.#openRow(quick);
    const isInRow = (index) => index >= lines.length;
    this.choose({
      name: 'Pause',
      items: ways.map(({ label, gloss, disabled }, i) => ({
        label, gloss, disabled, box: () => (isInRow(i) ? plates[i - lines.length].box : list.rowBox(i)),
      })),
      light: (index) => {
        const colorOf = (i, usual) => (ways[i].disabled ? (i === index ? DULL_CHOSEN : DULL) : i === index ? CHOSEN : usual);
        list.setList(lines.map(({ label }, i) => ({ text: label, color: colorOf(i, null) })));
        plates.forEach(({ plate }, i) => colorPlate(plate, quick[i].label, colorOf(lines.length + i, WHITE)));
      },
      turn: (step) => { // sideways through the plates, which stand in a row
        const { index } = this.choice;
        const next = index + step;
        if (!isInRow(index) || !isInRow(next) || next >= ways.length) return;
        this.choice.change({ index: next });
        soundCursor(this.desk);
      },
      pick: (index) => {
        if (ways[index].closes) this.close();
        return ways[index].go();
      },
      cancel: () => this.close(),
      back: false, // the first line is the way back
    });
  }

  #openRow(ways) {
    const { width, gap, y, height, size, reach } = ROW;
    const left = 320 - (ways.length * (width + gap) - gap) / 2;
    return ways.map(({ label }, i) => {
      const x = left + width / 2 + i * (width + gap);
      const plate = this.openWindow(PLATE, { z: Z.list });
      shapePlate(plate, { text: label, x, y, width, height, size });
      return { plate, box: [x - width / 2, y - reach, x + width / 2, y + reach] };
    });
  }

  #openSmall(n, { file, here }) {
    const window = this.openWindow(n, { z: Z.list, scale: SCALE });
    window.shift = { x: 320 * (1 - SCALE), y: here - file * SCALE };
    return window;
  }

  /** What lies over it has the picture for itself. */
  update() {
    super.update();
    for (const window of this.windows) window.hidden = !this.active;
  }
}
