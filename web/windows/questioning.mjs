// The questioning of a witness (0x2cc270): one statement at a time on the red panel 036, with the name plate 037 and
// the arrows 051. A statement of more than two rows is read with up and down or by the mark in the corner.

import { isHalfWidth, wrap } from '../../engine/letters.mjs';
import { isTranslated, quoteOf } from '../../engine/translation.mjs';
import { goRound } from '../pages.mjs';
import { Buttons } from './buttons.mjs';
import { TurningScreen } from './turning.mjs';

const Z = 600;
const PANEL = { window: 36, box: 100, mark: 101, text: 300, rows: 2, margin: 20 };
const PLATE = { window: 37, name: 301, otherNode: 100 };
const ARROWS = 51;
const MARK = { down: 2, up: 8 }; // the clips in which it blinks: there is more below, or this is the end
const HALVES = 36; // letters of half the width in a row (0x2cbea0)
const LATIN = { room: 455, size: 25 }; // the same for English, in pixels

/** Cuts a statement into rows, wherever a row is full. English is cut between words. */
export function cutRows(text) {
  if (isTranslated()) return wrap(text, LATIN.room, LATIN.size);
  const rows = [''];
  let halves = 0;
  for (const char of text) {
    const width = isHalfWidth(char) ? 1 : 2;
    if (halves + width > HALVES) {
      rows.push('');
      halves = 0;
    }
    rows[rows.length - 1] += char;
    halves += width;
  }
  return rows;
}

/** `<question>`: answers with the number of the statement, from 0. There is no way back. */
export class QuestioningScreen extends TurningScreen {
  static windows = [PANEL.window, PLATE.window, ARROWS];

  #lines;
  #answer;
  #at;
  #panel = null;
  #plate = null;
  #rows;
  #top; // the first row in view
  #mark;

  constructor({ request: { lines, selected }, answer }) {
    super();
    this.#lines = lines;
    this.#at = Math.min(selected, lines.length - 1);
    this.#answer = answer;
  }

  open() {
    this.#mark = this.addButtons(new Buttons(this, { name: 'Text', list: () => this.#listMark() }));
    if (this.#lines.length > 1) this.openArrows(ARROWS, Z, ['Previous statement', 'Next statement']);
    this.choose({
      name: 'Which statement to question',
      items: this.#openStatement(0),
      wrap: false,
      repeat: false,
      turn: (step) => this.turnByKey(step),
      edge: (step) => this.#scrollTo(this.#top + step),
      pick: () => {
        this.close();
        this.#answer(this.#at);
      },
    });
  }

  #openStatement(step) {
    const { speaker, text } = this.#lines[this.#at];
    this.#panel = this.nextWindow(this.#panel, PANEL.window, Z, step);
    this.#plate = this.nextWindow(this.#plate, PLATE.window, Z, step);
    this.#plate.hiddenNodes.add(PLATE.otherNode);
    this.#plate.setText(PLATE.name, speaker);
    this.#rows = cutRows(text);
    if (!this.#isLong) this.#panel.hiddenNodes.add(PANEL.mark);
    this.#scrollTo(0);
    return [{ label: quoteOf(speaker, text), gloss: 'Question this statement', box: () => this.#box }];
  }

  openPage(step) {
    this.#at = goRound(this.#at, step, this.#lines.length);
    const items = this.#openStatement(step);
    this.choice.change({ items });
    this.desk.tell(items[0].label);
  }

  get #isLong() {
    return this.#rows.length > PANEL.rows;
  }

  get #isAtEnd() {
    return this.#top + PANEL.rows >= this.#rows.length;
  }

  #scrollTo(row) {
    if (row < 0 || (row > 0 && row + PANEL.rows > this.#rows.length)) return;
    this.#top = row;
    this.#panel.setText(PANEL.text, this.#rows.slice(row, row + PANEL.rows));
    this.#panel.play(this.#isAtEnd ? MARK.up : MARK.down, { loop: true });
    this.#mark.change();
  }

  /** The panel leaves room for the mark, a button of its own, and at its empty sides for fingers on the arrows. */
  get #box() {
    const [left, top, right, bottom] = this.#panel.restBox(PANEL.box);
    return [left + PANEL.margin, top, this.#isLong ? this.#panel.restBox(PANEL.mark)[0] : right - PANEL.margin, bottom];
  }

  /** At the end it leads back to the first row, or a mouse could never get there. */
  #listMark() {
    if (!this.#isLong) return [];
    const box = this.#panel.restBox(PANEL.mark);
    return [this.#isAtEnd
      ? { id: 'mark', label: '最初から', gloss: 'Back to the first line', box, go: () => this.#scrollTo(0) }
      : { id: 'mark', label: '続き', gloss: 'Read on', box, go: () => this.#scrollTo(this.#top + 1) }];
  }
}
