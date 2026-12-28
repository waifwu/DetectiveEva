// What the keys do: window 054, with our keys where the original has the buttons of its pad. The original has only the
// first of the pages in help-pages.mjs. On those for a gamepad a line can be picked: the next button that is pressed then
// does what stands there.

import { CHOSEN } from '../../engine/windows.mjs';
import { bind, buttonFor, canBind, isUsual, resetBindings, signOf } from '../pad-bindings.mjs';
import { Buttons } from './buttons.mjs';
import { SOUNDS } from './choice.mjs';
import { LINES, PAGES } from './help-pages.mjs';
import { isGamepad } from './hud/names.mjs';
import { PLATE, colorPlate, shapePlate } from './plate.mjs';
import { Screen } from './screen.mjs';

const TITLE = 300; // its area

/** The plate that leads to the next page. */
const TURN = { x: 520, y: 61, z: 474, width: 90, height: 28, size: 18 };

const ROW = { left: 76, right: 560, above: 4, below: 26 };
const ROWS = 400; // the areas of the lines
const WORDS = { x: 245, z: -15, size: 22 }; // the places in the file go away with the pictures
const WHITE = [1, 1, 1];
const DULL = [0.56, 0.6, 0.57];
const DULL_CHOSEN = [0.52, 0.64, 0.3];

/** The plate of a key. Its middle is that of the original's buttons, and `y` counts from the top of the words. */
const KEY = { x: 155, y: 12, z: 474, height: 25, gap: 8, size: 16, short: 40, long: 70, wide: 124 };

/** The original's pictures of its buttons, by their numbers in pad-bindings.mjs. START and SELECT are called otherwise now. */
const PICTURES = { 0: 104, 1: 101, 2: 103, 3: 102, 4: 105, 5: 107, 6: 106, 7: 108 };
/** At the lower edge of the pages for a gamepad: what to do, and the way back to the original's buttons. */
const FOOT = { id: 450, x: 76, y: 432, z: -15, size: 15 };
const FOOTNOTES = {
  pick: '行を選んでから、新しいボタンを押してください',
  press: 'コントローラーのボタンを押してください',
  refused: 'そのボタンは必要です。他のボタンを押してください',
};
const RESET = { label: '初期設定', gloss: 'Back to the usual buttons', plate: { x: 141, y: 463, width: 130, height: 30, size: 18 }, z: 474 };
/** For the help in English, which a screen reader reads. */
const SPOKEN = { '×': 'Cross', '○': 'Circle', '□': 'Square', '△': 'Triangle', '—': 'No button' };

const boxOf = ({ x, y, width, height }) => [x - width / 2, y - height / 2, x + width / 2, y + height / 2];

/** `game.menus.openHelp()` opens it, and closes it again. Also from the title. `page`: the id of the first page to show. */
export class HelpScreen extends Screen {
  static windows = [54, PLATE];

  constructor({ game, page = null }) {
    super();
    this.game = game;
    this.start = page;
  }

  get holds() {
    return true;
  }

  get caption() {
    return this.#asking === null ? super.caption : 'Press a button on the controller. A direction or Escape leaves it as it is';
  }

  #window;
  #page = 0;
  #plates = [];
  #reset = null; // its plate
  #turning;
  #asking = null; // the line that waits for its button
  #signs = null;

  open() {
    const start = this.start ?? (isGamepad(this.game.pad?.device) ? 'pad' : 'story');
    this.#page = PAGES.findIndex(({ id }) => id === start);
    this.#plates = [];
    this.#asking = null;
    this.#signs = this.#signsNow;
    this.#window = this.openWindow(54, { z: 490 });
    LINES.forEach(({ y }, i) => this.#window.addArea(ROWS + i, { ...WORDS, y }));
    const { id, ...foot } = FOOT;
    this.#window.addArea(id, foot);
    this.choose({
      name: 'What the keys do',
      role: 'listbox',
      items: this.#items,
      light: (index) => this.#light(index),
      turn: (step) => this.#turn(step),
      pick: (index) => this.#pick(index),
      cancel: () => {
        if (this.#asking !== null) return this.#ask(null);
        this.close();
        return false; // silent, as in the original (0x2ba520)
      },
    });
    this.#turning = this.addButtons(new Buttons(this, {
      name: 'Pages',
      list: () => {
        const { name, gloss } = PAGES[this.#beside(1)];
        return [{ id: 'turn', label: name, gloss, box: boxOf(TURN), go: () => this.#turn(1) }];
      },
    }));
    this.#show();
    this.choice.change();
  }

  /** The number of the page so many further on. After the last comes the first. */
  #beside(step) {
    return (this.#page + step + PAGES.length) % PAGES.length;
  }

  get #lines() {
    return PAGES[this.#page].lines;
  }

  /** The actions that the lines of the page belong to, or nothing if it is one with keys. */
  get #group() {
    return PAGES[this.#page].group;
  }

  /** Whose signs the buttons have. */
  get #signsNow() {
    return this.game.pad?.signs ?? 'xbox';
  }

  get #items() {
    const lines = this.#lines.map((line) => ({
      label: line.label,
      gloss: this.#sayLine(line),
      role: 'option',
      box: () => [ROW.left, line.y - ROW.above, ROW.right, line.y + ROW.below],
    }));
    if (!this.#group) return lines;
    const { label, gloss, plate } = RESET;
    return [...lines, { label, gloss, role: 'option', disabled: isUsual(this.#group), box: () => boxOf(plate) }];
  }

  #sayLine({ keys, said, join = ' or ', gloss, action }) {
    if (keys) return `${said ?? keys.join(join).normalize('NFKC')}: ${gloss}`;
    const sign = signOf(this.#group, action, this.#signs);
    return `${SPOKEN[sign] ?? sign}: ${gloss}`;
  }

  #light(index) {
    LINES.forEach((_, i) => {
      this.#window.setText(ROWS + i, this.#lines[i]?.label ?? null, { color: i === index ? CHOSEN : WHITE });
    });
    if (!this.#reset) return;
    const isChosen = index === this.#lines.length;
    const colors = isUsual(this.#group) ? [DULL, DULL_CHOSEN] : [WHITE, CHOSEN];
    colorPlate(this.#reset, RESET.label, colors[Number(isChosen)]);
  }

  #turn(step) {
    this.#ask(null);
    this.#page = this.#beside(step);
    this.desk.play(SOUNDS.move);
    this.#refresh({ index: 0 });
    this.#turning.change();
  }

  /** A page turns at once, and so does what changes on it. */
  #refresh(place = {}) {
    this.#show();
    for (const plate of this.#plates) plate.finish();
    this.choice.change({ items: this.#items, ...place });
  }

  // Other buttons for a gamepad

  #pick(index) {
    if (!this.#group || !this.game.pad) return false;
    if (index < this.#lines.length) return this.#ask(index === this.#asking ? null : index);
    this.#ask(null);
    resetBindings(this.#group);
    this.#refresh();
    return true;
  }

  /** Waits for the button of a line, or with null no longer. */
  #ask(index) {
    if (index === this.#asking) return;
    this.#asking = index;
    this.game.pad.asks = index === null ? null : (button) => this.#take(button);
    this.#refresh();
  }

  #take(button) {
    if (!canBind(button)) return;
    if (bind(this.#group, this.#lines[this.#asking].action, button)) {
      this.#note('refused');
      return;
    }
    this.desk.play(SOUNDS.confirm);
    this.#ask(null);
  }

  #note(name) {
    this.#window.setText(FOOT.id, name ? FOOTNOTES[name] : null, { color: name === 'pick' ? WHITE : CHOSEN });
  }

  /** Any other key ends the waiting, and an arrow moves on as well. */
  press(key) {
    if (this.#asking !== null) {
      this.#ask(null);
      if (key === 'confirm' || key === 'cancel') return true;
    }
    return super.press(key);
  }

  click() {
    if (this.#asking !== null) this.#ask(null);
    super.click();
  }

  update() {
    if (this.#signs !== this.#signsNow) { // another gamepad
      this.#signs = this.#signsNow;
      if (this.#group) this.#refresh();
    }
    super.update();
  }

  close(options) {
    if (this.isOpen && this.game.pad) this.game.pad.asks = null;
    super.close(options);
  }

  // The page

  /** The title, and the plates of the page. */
  #show() {
    const { title, lines, group } = PAGES[this.#page];
    this.#window.setText(TITLE, title);
    this.#note(group ? (this.#asking === null ? 'pick' : 'press') : null);
    for (const plate of this.#plates) {
      plate.instant = true;
      plate.close();
    }
    this.windows = this.windows.filter((window) => !this.#plates.includes(window));
    for (const { icon } of LINES) this.#window.hiddenNodes.add(icon);
    this.#plates = lines.flatMap(({ keys, said, action, y }, i) => (
      group ? this.#openButton(action, y, i === this.#asking) : this.#openKeys(keys, y + KEY.y, said !== undefined)));
    this.#plates.push(this.#openPlate(PAGES[this.#beside(1)].name, TURN));
    this.#reset = group ? this.#openPlate(RESET.label, { ...RESET.plate, z: RESET.z }) : null;
    if (this.#reset) this.#plates.push(this.#reset);
  }

  #openPlate(text, { z, ...place }) {
    const plate = this.openWindow(PLATE, { z });
    shapePlate(plate, { text, ...place });
    return plate;
  }

  /** The button of a line: the original's picture of it if there is one, or a plate with what stands on it. */
  #openButton(action, y, isAsked) {
    const icon = this.#signs === 'gamepad' && !isAsked && PICTURES[buttonFor(this.#group, action)];
    if (!icon) return this.#openKeys([isAsked ? '…' : signOf(this.#group, action, this.#signs)], y + KEY.y);
    this.#window.hiddenNodes.delete(icon);
    this.#window.moveNode(icon, { y: y - LINES.find((line) => line.icon === icon).y });
    return [];
  }

  /** The keys of a line, side by side. */
  #openKeys(keys, y, isWide = false) {
    const widths = keys.map((key) => (isWide ? KEY.wide : key.length > 1 ? KEY.long : KEY.short));
    let x = KEY.x - (widths.reduce((sum, width) => sum + width) + KEY.gap * (keys.length - 1)) / 2;
    return keys.map((key, i) => {
      const [width, { z, height, size, gap }] = [widths[i], KEY];
      const plate = this.openWindow(PLATE, { z });
      shapePlate(plate, { text: key, x: x + width / 2, y, width, height, size });
      x += width + gap;
      return plate;
    });
  }
}
