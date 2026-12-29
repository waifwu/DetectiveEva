// The two pages of options: 022 with 026 and 027, and 023 with 028 and 030. What is changed counts at once.
// There is no way to undo it: confirm and cancel both lead back to the tabs, with the same sound.

import { language } from '../../engine/translation.mjs';
import { labelWidth, languageRow } from '../../engine/window-labels.mjs';
import { LANGUAGES } from '../language.mjs'; // in the order of its words
import { LOUDEST, applyLevels, levelsOf, partOf } from '../settings.mjs';
import { Buttons } from './buttons.mjs';
import { SOUNDS, soundCursor } from './choice.mjs';
import { Page } from './frame.mjs';
import { Notice } from './prompts.mjs';
import { SampleText } from './sample-text.mjs';

const Z = 500;

/** `pick` and `cancel` of both pages. */
const waysOut = (page) => ({
  pick: () => page.back(),
  cancel: () => {
    page.desk.play(SOUNDS.confirm);
    page.back();
    return false;
  },
});

/** The mouse, a finger or the Tab key on a button at the side of a row takes the cursor there. */
function goToRow(page, row) {
  if (!page.active) page.enter();
  if (row === page.choice.index) return;
  page.choice.change({ index: row });
  soundCursor(page.desk);
}

/** The rows from above. `samples` as for `Sound.sample`, one of them by chance (0x2d7610, 0x450f5c). */
const VOLUMES = [
  {
    setting: 'storyVoice', part: 'story', group: 'voice', label: '音声', gloss: 'Voices in the story',
    samples: ['snj0010128', 'ask0060027', 'rei0060025', 'kwr2001067', 'mst0010003', 'gnd0010018', 'kuz0050001', 'kel0030019',
      'tuj0050007', 'kns0050013', 'hkr0050032'],
  },
  { setting: 'storyMusic', part: 'story', group: 'music', label: 'BGM', gloss: 'Music in the story', samples: [4] },
  { setting: 'storyEffects', part: 'story', group: 'effects', label: '効果音', gloss: 'Effects in the story', samples: [39] },
  {
    setting: 'fightVoice', part: 'fight', group: 'voice', label: '音声', gloss: 'Voices in fights',
    samples: ['snj02001019', 'snj02001031', 'rei2001019', 'rei2001022', 'ask2001026', 'ask2001032'],
  },
  { setting: 'fightMusic', part: 'fight', group: 'music', label: 'BGM', gloss: 'Music in fights', samples: [18] },
  { setting: 'fightEffects', part: 'fight', group: 'effects', label: '効果音', gloss: 'Effects in fights', samples: [1001, 1033, 1037] },
];
const WORD = 102; // the node of the first row's word in window 026
const bar = (row, value) => 100 + 10 * row + value; // in window 027
const BARS = { left: 202, right: 562 }; // ten of them, each in the middle of 36 pixels

/**
 * "L1ボタン = 音量テスト" stands at the top of window 026. Here a note takes the place of the button, and stands at the end
 * of every row, where it can be clicked.
 */
const SIGN = '♪';
const HEAD = { button: 108, words: 109, area: 301, gap: 15 };
const SIGNS = { area: 302, x: 582, size: 20, box: 14, color: [0.62, 0.8, 0.8], chosen: [1, 1, 1] };

/** Six volumes from 0 to 9: those of the story, and those of the fights. */
export class VolumePage extends Page {
  static windows = [22, 26, 27];
  static tab = { window: 22, label: '音量調節', gloss: 'Volume' };

  #game;
  #words;
  #bars;
  #parts; // by group: which of its two volumes counts now

  constructor({ game }) {
    super();
    this.#game = game;
  }

  open() {
    this.#words = this.openWindow(26, { z: Z });
    this.#bars = this.openWindow(27, { z: Z });
    const part = partOf(this.#game.story);
    this.#parts = { voice: part, music: part, effects: part };
    this.#placeSigns();
    this.#showBars();
    this.choose({
      name: 'Volume',
      items: this.#items,
      light: (row) => this.#light(row),
      turn: (step) => this.#set(this.choice.index, this.#valueOf(this.choice.index) + step),
      slide: (row, value) => this.#set(row, value),
      ...waysOut(this),
    });
    this.addButtons(new Buttons(this, {
      name: 'Listen',
      list: () => VOLUMES.map(({ gloss }, row) => ({
        id: row, label: '音量テスト', gloss: `Listen: ${gloss.toLowerCase()}`, box: this.#signBox(row), go: () => this.listen(),
      })),
      onpoint: ({ id }) => goToRow(this, id),
    }));
  }

  #valueOf(row) {
    return this.#game.settings[VOLUMES[row].setting];
  }

  get #items() {
    return VOLUMES.map(({ label, gloss }, row) => ({
      label,
      gloss,
      range: { min: 0, max: LOUDEST, value: this.#valueOf(row) },
      box: () => {
        const [, top, , bottom] = this.#bars.restBox(bar(row, LOUDEST));
        return [BARS.left, top, BARS.right, bottom];
      },
    }));
  }

  /** It stops at both ends. */
  #set(row, value) {
    if (value < 0 || value > LOUDEST || value === this.#valueOf(row)) return;
    this.#game.changeSettings({ [VOLUMES[row].setting]: value });
    this.#hear(row);
    this.desk.play(SOUNDS.move);
    this.#showBars();
    this.choice.change({ items: this.#items });
  }

  /** From now on its group has the volume of this row. The other groups keep that of the last row that was used. */
  #hear(row) {
    const { settings, sound } = this.#game;
    this.#parts[VOLUMES[row].group] = VOLUMES[row].part;
    for (const [group, part] of Object.entries(this.#parts)) sound?.setLevel(group, levelsOf(settings, part)[group]);
  }

  /** Plays a sample for the row with the cursor. */
  listen() {
    const { group, samples } = VOLUMES[this.choice.index];
    this.#hear(this.choice.index);
    this.#game.sound?.sample(group, samples[Math.floor(Math.random() * samples.length)]);
  }

  // What is drawn

  #light(row) {
    this.#words.lit = new Set(row === -1 ? [] : [WORD + row]);
    VOLUMES.forEach((_, i) => {
      this.#words.setText(SIGNS.area + i, SIGN, { color: i === row ? SIGNS.chosen : SIGNS.color });
    });
  }

  /** The bar of 0 is always lit. */
  #showBars() {
    this.#bars.lit = new Set(VOLUMES.flatMap((_, row) => (
      Array.from({ length: this.#valueOf(row) + 1 }, (__, value) => bar(row, value)))));
  }

  /** They hang on the words, and so they fade with them. */
  #placeSigns() {
    const words = this.#words;
    const look = { size: SIGNS.size, align: 'center' };
    words.hiddenNodes.add(HEAD.button);
    words.addArea(HEAD.area, { ...look, node: HEAD.words });
    words.setText(HEAD.area, SIGN);
    VOLUMES.forEach((_, row) => words.addArea(SIGNS.area + row, { ...look, node: WORD + row }));
  }

  /** The words are of different lengths, and their nodes in the middle of them. */
  #alignSigns() {
    const head = this.#words.labels.find(({ node }) => node === HEAD.words);
    if (head) this.#words.areas.get(HEAD.area).x = -labelWidth(head) / 2 - HEAD.gap;
    VOLUMES.forEach((_, row) => {
      const node = this.#words.node(WORD + row);
      if (node) this.#words.areas.get(SIGNS.area + row).x = SIGNS.x - node.x;
    });
  }

  #signBox(row) {
    const [, top, , bottom] = this.#words.restBox(WORD + row);
    const middle = (top + bottom) / 2;
    return [SIGNS.x - SIGNS.box, middle - SIGNS.box, SIGNS.x + SIGNS.box, middle + SIGNS.box];
  }

  update() {
    super.update();
    this.#alignSigns();
  }

  /** The samples end, and the volumes of where the player is count again. */
  close(how) {
    if (!this.isOpen) return;
    const { settings, sound } = this.#game;
    sound?.endSamples();
    applyLevels(settings, this.#game);
    super.close(how);
  }
}

const SPEEDS = [
  ['遅い', 'slow'], ['やや遅い', 'rather slow'], ['普通', 'normal'], ['やや速い', 'rather fast'], ['速い', 'fast'], ['瞬時', 'at once'],
];
const KINDS = [['なし', 'off'], ['既読スキップ', 'only lines you have read'], ['全文スキップ', 'every line']];

/** `node` has the name of the row, `first` is the node of its first word, and `down` is how far it moves, see below. */
const ROWS = [
  { setting: 'textSpeed', label: '文字表示速度', gloss: 'Text speed', node: 101, first: 107, down: 30, words: SPEEDS },
  { setting: 'autoPause', label: 'オートテキスト', gloss: 'Auto speed', node: 102, first: 113, down: 14, words: SPEEDS },
  { setting: 'skip', label: 'メッセージスキップ', gloss: 'Skip', node: 103, first: 119, down: 0, words: KINDS },
];
/**
 * The original's first row is for the vibration of the controller. There is none here, and this takes its place. It is no
 * setting, see full-screen.mjs.
 */
const FULL_SCREEN = { label: 'フルスクリーン', gloss: 'Full screen', node: 100, first: 105, words: [['ON', 'on'], ['OFF', 'off']] };
/**
 * The row for the language has no nodes in the file, but labels of its own, `up` over the text speed. Below the full screen
 * the rows of the original move `down` for it, so that all five are equally far apart. Where the browser has no full screen,
 * it takes that place, and the others stay.
 */
const LANGUAGE = { label: '言語', gloss: 'Language', words: [['English', 'English'], ['Español', 'Spanish'], ['日本語', 'Japanese']], up: { below: 42.5, first: 55 } };
/** Without its texts. */
const MISSING = {
  en: '英語のテキストを読み込めませんでした。\nサーバーを確認してください。',
  es: 'スペイン語のテキストを読み込めませんでした。\nサーバーを確認してください。',
};
const nodesOf = ({ node, first, words }) => [node, ...words.map((_, i) => first + i)];
const SAMPLE = 300; // the text area of window 030

/** The full screen, the language, the speed of the text, the pause of automatic text, and what Skip does. A sample text runs below. */
export class DisplayPage extends Page {
  static windows = [23, 28, 30];
  static tab = { window: 23, label: '振動/表示', gloss: 'Display' };

  #game;
  #words;
  #paper;
  #sample;
  #buttons;
  #rows;
  #ownLabels; // of the row for the language: its name, and its words
  #isFull; // as it is shown

  constructor({ game }) {
    super();
    this.#game = game;
    this.#rows = game.fullScreen.isPossible ? [FULL_SCREEN, LANGUAGE, ...ROWS] : [LANGUAGE, ...ROWS];
  }

  open() {
    this.#words = this.openWindow(28, { z: Z });
    this.#paper = this.openWindow(30, { z: Z });
    const isBelow = this.#rows.includes(FULL_SCREEN);
    if (isBelow) for (const row of ROWS) for (const node of nodesOf(row)) this.#words.moveNode(node, { y: row.down });
    else for (const node of nodesOf(FULL_SCREEN)) this.#words.hiddenNodes.add(node);
    const [name, ...values] = languageRow(isBelow ? LANGUAGE.up.below : LANGUAGE.up.first);
    this.#ownLabels = { name, values };
    this.#words.labels.push(name, ...values);
    this.#isFull = this.#game.fullScreen.isOn;
    this.#startSample();
    this.choose({
      name: 'Display',
      items: this.#items,
      light: (row) => this.#light(row),
      turn: (step) => {
        const { index } = this.choice;
        const { length } = this.#rows[index].words;
        const value = this.#valueOf(index) + step;
        // Two words don't go round: left is one and right the other, or a key that is held would switch again and again.
        // Neither do the languages, which the game has to load.
        if (length === 2 || this.#rows[index] === LANGUAGE) this.#set(index, Math.min(length - 1, Math.max(0, value)));
        else this.#set(index, (value + length) % length);
      },
      ...waysOut(this),
    });
    this.#buttons = this.addButtons(new Buttons(this, {
      name: 'Values',
      list: () => this.#rows.flatMap(({ words, first }, row) => words.map(([label], value) => ({
        id: first ? first + value : label, row, label, gloss: this.#say(row, value), pressed: value === this.#valueOf(row),
        box: first ? this.#words.restBox(first + value) : this.#words.labelBox(this.#ownLabels.values[value]),
        go: () => this.#set(row, value),
      }))),
      onpoint: ({ row }) => goToRow(this, row),
    }));
  }

  #valueOf(row) {
    if (this.#rows[row] === LANGUAGE) return LANGUAGES.indexOf(language());
    const { setting } = this.#rows[row];
    return setting ? this.#game.settings[setting] : Number(!this.#isFull);
  }

  #say(row, value) {
    const { gloss, words } = this.#rows[row];
    return `${gloss}: ${words[value][1]}`;
  }

  get #items() {
    return this.#rows.map(({ label, node }, row) => ({
      label, gloss: this.#say(row, this.#valueOf(row)),
      box: () => (node ? this.#words.restBox(node) : this.#words.labelBox(this.#ownLabels.name)),
    }));
  }

  #set(row, value) {
    if (value === this.#valueOf(row)) return;
    const { setting } = this.#rows[row];
    this.desk.play(SOUNDS.move);
    if (this.#rows[row] === LANGUAGE) {
      this.#changeLanguage(value);
      return;
    }
    if (!setting) {
      this.#game.fullScreen.set(value === 0); // the row follows once the browser has done it
      return;
    }
    this.#game.changeSettings({ [setting]: value });
    if (setting !== 'skip') this.#startSample();
    this.#showValues();
  }

  /** The game opens this page anew then, in the other language. */
  async #changeLanguage(value) {
    if (await this.#game.changeLanguage(LANGUAGES[value]) || !this.isOpen) return;
    this.desk.open(new Notice({
      text: MISSING[LANGUAGES[value]],
      about: `The ${LANGUAGE.words[value][1]} texts can't be loaded. Check the connection to the server.`,
      done: () => {},
    }));
  }

  #showValues() {
    this.choice.change({ items: this.#items });
    this.#buttons.change();
  }

  /** The words that are set are always lit, the name of a row only under the cursor. */
  #light(row) {
    this.#words.lit = new Set(this.#rows.flatMap(({ first }, i) => (first ? [first + this.#valueOf(i)] : [])));
    if (this.#rows[row]?.node) this.#words.lit.add(this.#rows[row].node);
    const { name, values } = this.#ownLabels;
    name.lit = this.#rows[row] === LANGUAGE;
    values.forEach((label, value) => { label.lit = LANGUAGES[value] === language(); });
  }

  #startSample() {
    this.#sample = new SampleText(this.#game.settings, { isEndless: !this.desk.calm });
  }

  update() {
    super.update();
    if (!this.isOpen) return;
    if (this.#isFull !== this.#game.fullScreen.isOn) {
      this.#isFull = !this.#isFull; // also by a key, or the browser's own way out
      this.#showValues();
    }
    if (this.#paper.settled) this.#sample.update();
    this.#paper.setText(SAMPLE, this.#sample.text);
  }
}
