// The evidence (0x2d1090): the list 016 and one piece in detail 018, both with the arrows 017, and the question 019
// whether to use it.

import { threeDigits } from '../../engine/digits.mjs';
import { wrap } from '../../engine/letters.mjs';
import { isTranslated } from '../../engine/translation.mjs';
import { goRound } from '../pages.mjs';
import { SOUNDS } from './choice.mjs';
import { Question } from './prompts.mjs';
import { Screen } from './screen.mjs';
import { TurningScreen } from './turning.mjs';

const NOTHING = new Set();
const LIST = { window: 16, z: 600, bars: 100, names: 300, rows: 6, margin: 22 };
const DETAIL = { window: 18, z: 590, panel: 101, picture: 102, name: 301, text: 300 };
const PICTURE = { width: 128, height: 96 };
/** A translated text in detail. Its place in the file is `top`. A long one begins higher, to end at `bottom`, inside of the frame. */
const WORDS = { room: 420, size: 20, line: 23, top: 274, bottom: 424 };
const PANEL_BOTTOM = 446; // without the tongue below its frame, which the plate for the way back covers
const ARROWS = { window: 17, z: 580 };
const USE = { window: 19, z: 570 };

/** What is drawn of a bar. Its picture has empty sides, which would come close to the arrows. */
function barBox(window, i) {
  const [left, top, right, bottom] = window.restBox(LIST.bars + i);
  return [left + LIST.margin, top, right - LIST.margin, bottom];
}

function writeTranslated(window, lines) {
  const { room, size, line, top, bottom } = WORDS;
  const rows = lines.flatMap((one) => wrap(one, room, size));
  const end = top + (rows.length - 1) * line + size;
  window.setText(DETAIL.text, rows);
  Object.assign(window.areas.get(DETAIL.text), { line, y: Math.min(0, bottom - end) });
}

/** Fills window 018 with a piece of evidence, and gives its button. Without a picture of its own it has number 0. */
function fillDetail(window, game, item) {
  const { name, lines, picture } = game.describe(item);
  window.setText(DETAIL.name, name);
  if (isTranslated()) writeTranslated(window, lines);
  else window.setText(DETAIL.text, lines);
  window.pictures = [{
    image: game.pictures.get(`itm/${threeDigits(picture)}`),
    node: DETAIL.picture,
    ...PICTURE,
  }];
  return {
    label: [name, ...lines].join(' ').trim(),
    box: () => [...window.restBox(DETAIL.panel).slice(0, 3), PANEL_BOTTOM],
  };
}

/** `<itemsel>`: answers with the item, or -1. With `present`, `<itemsel p>`, the evidence is only there to be read. */
export class EvidenceScreen extends TurningScreen {
  static windows = [LIST.window, ARROWS.window, DETAIL.window, USE.window];

  #game;
  #request;
  #answer;
  #window = null; // of the page
  #page; // of the list
  #at = null; // which of the items is open in detail. Null: the list is
  #question = null;

  constructor({ game, request, answer }) {
    super();
    this.#game = game;
    this.#request = request;
    this.#answer = answer;
    // It opens on the page with the item used last. The original looks for that one, too (0x2d0d60), but nothing in it notes
    // which it was, and so it always opens on the first page.
    this.#page = Math.max(0, Math.floor(request.owned.indexOf(request.selected) / LIST.rows));
  }

  get #pages() {
    return Math.ceil(this.#request.owned.length / LIST.rows);
  }

  open() {
    this.choose({
      name: 'Evidence',
      items: this.#at === null ? this.#openList(0) : this.#openDetail(0),
      light: (index) => this.#light(index),
      pick: (index) => this.#pick(index),
      cancel: () => this.#cancel(),
      turn: (step) => this.turnByKey(step),
    });
  }

  /** Gives what can be chosen on the page. */
  #openList(step) {
    const window = this.nextWindow(this.#window, LIST.window, LIST.z, step);
    this.#window = window;
    this.#at = null;
    if (this.#pages > 1) this.openArrows(ARROWS.window, ARROWS.z, ['Previous page', 'Next page']);
    else this.closeArrows();
    const first = this.#page * LIST.rows;
    return this.#request.owned.slice(first, first + LIST.rows).map((item, i) => {
      const { name } = this.#game.describe(item);
      window.setText(LIST.names + i, name);
      return { label: name, box: () => barBox(window, i) };
    });
  }

  #openDetail(step) {
    const { owned, present } = this.#request;
    this.#window = this.nextWindow(this.#window, DETAIL.window, DETAIL.z, step);
    if (owned.length > 1) this.openArrows(ARROWS.window, ARROWS.z, ['Previous item', 'Next item']);
    const item = fillDetail(this.#window, this.#game, owned[this.#at]);
    this.desk.tell(item.label);
    return [{ ...item, gloss: present ? 'Back to the list' : 'Use this' }];
  }

  openPage(step) {
    if (this.#at === null) {
      this.#page = goRound(this.#page, step, this.#pages);
      this.choice.change({ items: this.#openList(step), index: 0 });
      this.desk.tell(`Page ${this.#page + 1} of ${this.#pages}`);
    } else {
      this.#at = goRound(this.#at, step, this.#request.owned.length);
      this.choice.change({ items: this.#openDetail(step) });
    }
  }

  /** A line is lit once its page is in its place. */
  #light(index) {
    if (this.#at === null) this.#window.lit = this.settled && index >= 0 ? new Set([LIST.bars + index]) : NOTHING;
  }

  #pick(index) {
    if (this.#at === null) {
      this.#at = this.#page * LIST.rows + index;
      this.choice.change({ items: this.#openDetail(0), index: 0 });
    } else if (this.#request.present) {
      this.#closeDetail();
      this.desk.play(SOUNDS.cancel);
      return false;
    } else {
      this.#question = this.desk.open(new Question({ // このアイテムを使用しますか？
        ...USE,
        about: 'Use this item?',
        start: 'yes',
        answer: (yes) => { if (yes) this.#leave(this.#request.owned[this.#at]); },
      }));
    }
    return true;
  }

  #cancel() {
    if (this.#at === null) this.#leave(-1);
    else this.#closeDetail();
  }

  /** Back to the page of the list from which it was opened. */
  #closeDetail() {
    this.choice.change({ items: this.#openList(0), index: 0 });
  }

  #leave(item) {
    this.close();
    this.#answer(item);
  }

  close(how) {
    this.#question?.close(how);
    super.close(how);
  }
}

/**
 * `<itemdetail>`: a new piece of evidence, shown like a line of the story: any press or click goes on, without a sound.
 * Answers with nothing. With automatic text or while skipping the story closes it by itself.
 */
export class DetailScreen extends Screen {
  static windows = [DETAIL.window];

  #game;
  #request;
  #answer;
  #z;

  /** `z`: how far back it is, if it has to be in front of something else. */
  constructor({ game, request, answer, z = DETAIL.z }) {
    super();
    this.#game = game;
    this.#request = request;
    this.#answer = answer;
    this.#z = z;
  }

  open() {
    const window = this.openWindow(DETAIL.window, { z: this.#z });
    const close = () => {
      this.close();
      this.#answer();
      return false;
    };
    this.choose({
      name: 'Evidence',
      items: [{ ...fillDetail(window, this.#game, this.#request.item), gloss: 'Go on' }],
      pick: close,
      cancel: close,
      back: false,
    });
  }

  click() {
    if (this.settled) this.press('confirm');
    else this.hurry();
  }
}
