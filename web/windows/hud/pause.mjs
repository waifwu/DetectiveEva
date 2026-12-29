// The pause of a fight: 058 PAUSE and, if the fight has a help text, 059 below it (0x346cf0). Above it stand our controls.
// The original has no menu here, and only START ends it. Ours has a row of plates at the lower edge for that, for giving
// up, the options and the title.

import { textWidth } from '../../../engine/letters.mjs';
import { t } from '../../../engine/translation.mjs';
import { CHOSEN } from '../../../engine/windows.mjs';
import { PLATE, colorPlate, shapePlate } from '../plate.mjs';
import { Question } from '../prompts.mjs';
import { Screen } from '../screen.mjs';
import { aimOf, controlsOf, controlsShown } from './glosses.mjs';
import { nameOf } from './names.mjs';
import { wordingOf } from './wordings.mjs';

/** In front of all other windows, so that they can go out of focus behind it. In the original at 0 and -10. */
const Z = { word: -50, help: -60, list: -45 };
export const BEHIND_PAUSE = -40;

/** The list of the controls, above the word. With touch it is short, so it can be large enough for a phone. */
const LIST = {
  usual: { columns: 2, size: 15, line: 25, aside: 112 },
  touch: { columns: 1, size: 22, line: 28, aside: 120 }, // or the first row would go under the large buttons of the page
  top: 34, // below the buttons of the page
  left: 24,
  width: 592,
  gap: 14, // from the control to what it does
  edge: 10,
};

/** The plates of the menu, by their middles. */
const ROW = { left: 20, right: 620, y: 456, height: 34, gap: 8, size: 16, small: 14, few: 4, reach: 22 };
const WHITE = [1, 1, 1];

const idsOf = (ways) => ways.map(({ id }) => id).join();

/** Each column begins where the one before it leaves room. What is too wide for that stands in a single column. */
function columnsOf(controls, { columns, size, aside: most }) {
  const rows = Math.ceil(controls.length / columns);
  let free = 0;
  const laid = Array.from({ length: columns }, (_, column) => {
    const part = controls.slice(column * rows, (column + 1) * rows);
    const starts = part.map(({ control }) => textWidth(control, size) + LIST.gap);
    const aside = Math.min(most, Math.max(0, ...starts));
    const x = Math.max(free, LIST.left + (column * LIST.width) / columns);
    free = x + LIST.gap + Math.max(0, ...part.map(({ does }, row) => Math.max(aside, starts[row]) + textWidth(does, size)));
    return { part, starts, aside, x };
  });
  const fits = free - LIST.gap <= LIST.left + LIST.width + LIST.edge;
  return fits || columns === 1 ? { rows, laid } : columnsOf(controls, { columns: 1, size, aside: most });
}

export class FightPause extends Screen {
  static windows = [58, 59, PLATE];

  /** `ways()` gives the lines of its menu, see web/pause-ways.mjs. */
  constructor({ fight, device = () => 'keys', ways = () => [] }) {
    super();
    this.ways = ways;
    this.fight = fight;
    this.device = device;
  }

  get holds() {
    return true;
  }

  get caption() {
    if (this.choice?.index > 0) return this.choice.caption;
    const back = this.device() === 'touch' ? 'Paused' : `${nameOf('pause', this.device())} goes on`;
    return [`${back}.`, aimOf(this.fight.id, this.device())].filter(Boolean).join(' ');
  }

  #controls = null; // those in the list
  #layer = null;
  #help = null; // the window of the help text
  #ways = []; // the lines of the menu
  #plates = []; // and the plate of each, `{ plate, box }`

  open() {
    const { fight: { help, id }, desk } = this;
    this.openWindow(58, { z: Z.word });
    this.#help = help?.length ? this.openWindow(59, { z: Z.help }) : null;
    this.#showHelp();
    this.#layer = this.openWindow(null, { z: Z.list });
    const controls = controlsShown(id, this.device());
    this.#controls = JSON.stringify(controls);
    this.#openList(controls);
    this.#openWays();
    desk.tell(['Paused.', aimOf(id, this.device()), ...controlsOf(id, this.device()).map(({ control, does }) => `${control}: ${does}.`)]
      .filter(Boolean).join(' '));
  }

  /** The words know the text as a whole, as it stands in the script: in English its lines break elsewhere. */
  #showHelp() {
    const text = this.fight.help?.join('/');
    this.#help?.setList((wordingOf(text, this.device()) ?? t(text)).split('/'));
  }

  #openWays() {
    this.#openPlates(this.ways());
    if (!this.#ways.length) return;
    this.choose({
      name: 'Pause',
      sideways: true,
      items: this.#items,
      light: (index) => this.#plates.forEach(({ plate }, i) => colorPlate(plate, this.#ways[i].label, i === index ? CHOSEN : WHITE)),
      pick: (index) => {
        const { closes, go } = this.#ways[index];
        if (closes) this.close();
        return go();
      },
      cancel: () => this.close(),
      back: false,
    });
  }

  #openPlates(ways) {
    const { left, right, y, height, gap, reach } = ROW;
    const size = ways.length > ROW.few ? ROW.small : ROW.size;
    const width = (right - left - gap * (ways.length - 1)) / ways.length;
    this.#ways = ways;
    this.#plates = ways.map(({ label }, i) => {
      const plate = this.openWindow(PLATE, { z: Z.list });
      const x = left + width / 2 + i * (width + gap);
      shapePlate(plate, { text: label, x, y, width, height, size });
      return { plate, box: () => [x - width / 2, y - reach, x + width / 2, y + reach] };
    });
  }

  get #items() {
    return this.#ways.map(({ label, gloss, disabled }, i) => ({ label, gloss, disabled, box: this.#plates[i].box }));
  }

  /** The buttons of a gamepad have a line only while the player has one in hand. The cursor stays on its line. */
  #renewWays() {
    const ways = this.ways();
    if (!this.choice || idsOf(ways) === idsOf(this.#ways)) return;
    const old = this.#plates.map(({ plate }) => plate);
    for (const plate of old) {
      plate.instant = true;
      plate.close();
    }
    this.windows = this.windows.filter((window) => !old.includes(window));
    const { id } = this.#ways[this.choice.index];
    this.#openPlates(ways);
    for (const { plate } of this.#plates) plate.finish();
    this.choice.change({ items: this.#items, index: Math.max(0, ways.findIndex((way) => way.id === id)) });
  }

  #openList(controls) {
    const layer = this.#layer;
    layer.areas.clear();
    const list = LIST[this.device()] ?? LIST.usual;
    const { size, line } = list;
    const { rows, laid } = columnsOf(controls, list);
    const height = rows * line + 2 * LIST.edge;
    layer.pictures = [{ image: null, x: 320, y: LIST.top + height / 2, width: LIST.width + 4 * LIST.edge, height, z: 1, alpha: 0.6 }];
    for (const [column, { part, starts, aside, x }] of laid.entries()) {
      const place = { y: LIST.top + LIST.edge, size, line };
      const isLong = (row) => starts[row] > aside; // a long control moves its own words only
      layer.addArea(`control ${column}`, { ...place, x, color: CHOSEN });
      layer.addArea(`does ${column}`, { ...place, x: x + aside });
      layer.setText(`control ${column}`, part.map(({ control }) => control));
      layer.setText(`does ${column}`, part.map(({ does }, row) => (isLong(row) ? '' : does)));
      part.forEach(({ does }, row) => {
        if (!isLong(row)) return;
        layer.addArea(`does ${column} ${row}`, { ...place, x: x + starts[row], y: place.y + row * line });
        layer.setText(`does ${column} ${row}`, [does]);
      });
    }
  }

  /** The options or a question may lie over it, and take the whole picture. */
  update() {
    super.update();
    for (const window of this.windows) window.hidden = !this.active;
    if (!this.active) return;
    const controls = controlsShown(this.fight.id, this.device()); // the player may take up a gamepad here, or change its buttons
    if (JSON.stringify(controls) === this.#controls) return;
    this.#controls = JSON.stringify(controls);
    this.#openList(controls);
    this.#showHelp();
    this.#renewWays();
  }

  /** No key gets past it. */
  press(key) {
    if (this.choice) super.press(key);
    else if (key === 'cancel' && this.settled) this.close();
    return true;
  }

  /** A click beside the plates means nothing. */
  click() {}

  hurry() {}

  close(options) {
    if (!this.isOpen) return;
    super.close(options);
    if (!options?.reopens) this.fight.resume();
  }
}

/** Gives up on a fight. It starts on no, like the one for cutscenes. */
export class SkipFightQuestion extends Question {
  constructor({ answer }) {
    super({
      window: 60,
      z: -110, // also over the question after a lost fight
      text: '戦闘をスキップしますか？',
      about: 'Skip this fight? It counts as won.',
      start: 'no',
      holds: true,
      answer,
    });
  }
}
