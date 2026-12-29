// Screens that are ready to use: a list, a question with yes and no, and a notice. They close by themselves when
// something is picked, and then call back, as the original does: the closing clip goes on behind what follows.

import { labelsOf } from '../../engine/window-labels.mjs';
import { Screen } from './screen.mjs';

const MOVE_LIST = 39; // at the lower left, grows up and to the right. The others grow from the middle to all sides
const MIDDLE = 204; // of a list in the middle of the picture (0x34e480)

/** Opens the window of a list. `middle` is its height in the picture. `setList` fills it, and `rowBox` has the places. */
export function openList(screen, { window: n = 40, middle = MIDDLE, hides = false } = {}) {
  const list = screen.openWindow(n, { z: 600, hides });
  if (n !== MOVE_LIST) list.shift = { x: 0, y: middle - MIDDLE };
  return list;
}

/**
 * Lines to choose from, all in view at once. There is room for eleven.
 *
 * - `lines`: strings, or `{ label, gloss }` with English help
 * - `pick(index)`, `cancel()`: what follows. Without `cancel` one has to be picked
 * - `index`: where it starts. `window`: 40, or 39 for the list of places
 * - `middle`: the height of its middle in the picture, 204 if left out
 * - `name`, `back`: as for `Choice`
 */
export class ListScreen extends Screen {
  static windows = [40];

  #options;

  constructor(options) {
    super();
    this.#options = options;
  }

  open() {
    const { lines, pick, cancel, index = 0, window, middle, name, back } = this.#options;
    const items = lines.map((line) => (typeof line === 'string' ? { label: line } : line));
    const labels = items.map(({ label }) => label);
    const list = openList(this, { window, middle, hides: true });
    this.choose({
      name,
      back,
      index,
      items: items.map((item, i) => ({ ...item, box: () => list.rowBox(i) })),
      light: (at) => list.setList(labels, at),
      pick: (at) => {
        this.close();
        pick(at);
      },
      cancel: cancel && (() => {
        this.close();
        cancel();
      }),
    });
  }
}

/**
 * The windows for a question or a notice: the nodes of yes and no, and the text areas with and without them. 025 has
 * a panel for each thing that is done with files, and the areas of its panels follow one another.
 */
const PLATES = {
  19: { yes: 102, no: 103 }, // the question is part of its picture
  25: { yes: 103, no: 104, above: 303, alone: 300, panels: [100, 101, 102] },
  41: { yes: 101, no: 102, above: 301, alone: 300 },
  60: { yes: 101, no: 102, above: 301, alone: 300 },
};

/** Opens the window of a question or a notice, `area` is 'above' or 'alone'. */
function openPlate(screen, area, { text, title, window: n = 41, panel = 0, z }) {
  const plate = PLATES[n];
  const words = title ? labelsOf(n).map((one) => (one.node === plate.panels[panel] ? { ...one, word: title } : one)) : null;
  const window = screen.openWindow(n, { z, words });
  plate.panels?.forEach((node, i) => i !== panel && window.hiddenNodes.add(node));
  if (text) window.setText(plate[area] + panel, text);
  return window;
}

/**
 * Yes or no (0x2cd4c0). The way back counts as no, as everywhere in the original.
 *
 * - `text`: in Japanese, with a \n between two lines. `about`: the same question in English
 * - `answer(yes)`: true or false. If it gives false, it has made a sound of its own
 * - `start`: 'yes' or 'no', where the cursor starts
 * - `window`: 41, or 60, which is lower and leaves more of the picture free. 19 and 25 have their own uses, see `PLATES`.
 *   `panel` is that of 25, and `title` another word for its head
 * - `z`: 480 if left out. `holds`: the story stands still behind it
 */
export class Question extends Screen {
  static windows = [41, 60];

  #options;

  constructor(options) {
    super();
    this.#options = options;
  }

  get holds() {
    return this.#options.holds ?? false;
  }

  open() {
    const { about, answer, start, window: n = 41, z = 480 } = this.#options;
    const window = openPlate(this, 'above', { ...this.#options, z });
    const { yes, no } = PLATES[n];
    const answers = [{ label: 'はい', gloss: 'Yes', node: yes }, { label: 'いいえ', gloss: 'No', node: no }];
    const close = (isYes) => {
      this.close();
      return answer(isYes);
    };
    this.choose({
      name: about,
      about,
      sideways: true,
      index: start === 'yes' ? 0 : 1,
      items: answers.map(({ label, gloss, node }) => ({ label, gloss, box: () => window.restBox(node) })),
      light: (index) => { window.lit = new Set([answers[index].node]); },
      pick: (index) => close(index === 0),
      cancel: () => { close(false); },
      back: false,
    });
  }
}

/**
 * Only says something (0x2cf3e0), until it is pressed or clicked away, or until `close()`.
 *
 * - `text`, `about`, `window`, `panel`, `title`, `holds` as for `Question`. `z`: 400 if left out
 * - `done()`: after a press. Without it nothing but `close()` ends it
 */
export class Notice extends Screen {
  static windows = [41, 60];

  #options;

  constructor(options) {
    super();
    this.#options = options;
  }

  get holds() {
    return this.#options.holds ?? false;
  }

  get caption() {
    return this.#options.about;
  }

  open() {
    const { about, window: n = 41, z = 400 } = this.#options;
    const window = openPlate(this, 'alone', { ...this.#options, z });
    const { yes, no } = PLATES[n];
    for (const node of [yes, no]) window.hiddenNodes.add(node);
    this.desk.tell(about);
  }

  /** All keys end here, none of them reaches the story. */
  press(key) {
    if (key === 'confirm' || key === 'cancel') this.click();
    return true;
  }

  click() {
    const { done } = this.#options;
    if (!this.settled) this.hurry();
    else if (done) {
      this.close();
      done();
    }
  }
}
