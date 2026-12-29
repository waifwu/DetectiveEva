// The flowchart: the steps of a chapter from top to bottom, and beside every choice what there was to choose. What was
// picked last is green, what was tried before is white, and the rest is grey. A step that is picked leads back to it. The
// original has nothing like it, so it is made of plain lines and of the arrows of the evidence (017).

import { isTranslated, t } from '../../engine/translation.mjs';
import { CHOSEN } from '../../engine/windows.mjs';
import { Arrows } from './arrows.mjs';
import { SOUNDS } from './choice.mjs';
import { Question } from './prompts.mjs';
import { Screen } from './screen.mjs';
import { listenToScroll } from './scroll.mjs';

const Z = 470;
const ARROWS = { window: 17, z: 400, names: ['The chapter before', 'The next chapter'] };
const SHADE = { x: 320, y: 240, width: 640, height: 480, alpha: 0.86, z: 20 };
const HEAD = { x: 44, y: 16, size: 20, below: 44, small: 17 };
/** Where the steps are, and how high one is with so many options. */
const PANEL = { top: 82, bottom: 436 };
const STEP = { least: 34, line: 21, rim: 13 };
const heightOf = ({ options }) => Math.max(STEP.least, options.length * STEP.line + STEP.rim);
/** The line that joins the steps, the mark of a step on it, the words, and the options. */
const SPINE = { x: 52, width: 2, shade: 0.55 };
const MARK = { size: 12, known: 1, unknown: 0.4 };
const TITLE = { x: 74, size: 18, room: 236 };
const OPTION = { x: 332, size: 16, room: 276 };
const JOINT = { x: 318, from: 312, shade: 0.45 };
const FRAME = { left: 34, right: 606, alpha: 0.16 };
const WHITE = [1, 1, 1];
const GREY = [0.55, 0.58, 0.56];
const UNKNOWN = '？？？';
const BACK = { x: 572, y: 459 };

/** What a step is called: ［捜査］ and the place, ［証言］ and who testifies, or its own title. */
function titleOf({ step, visit }) {
  if (!visit) return UNKNOWN;
  if (!visit.name) return t(step.title);
  return `${t(step.title)}${isTranslated() ? ': ' : '　'}${t(visit.name)}`;
}

/** The lines for the options of a step: `{ text, color }`. */
function optionsOf({ step, visit }) {
  if (!visit || step.kind !== 'choice') return [];
  return visit.options.map(({ index, label }) => {
    const isBad = visit.bad.includes(index);
    const color = index === visit.picked ? CHOSEN : visit.tried.includes(index) ? WHITE : GREY;
    return { text: `${t(label)}${isBad ? `　${t('（ゲームオーバー）')}` : ''}`, color };
  });
}

/** `game.menus.openChart()` opens it, and closes it again. Also from the title. */
export class FlowchartScreen extends Screen {
  static windows = [ARROWS.window];

  #game;
  #chapter;
  #rows = []; // `{ step, visit, title, options, height }`
  #first = 0; // the first row in view
  #way = 0; // pixels that were scrolled without coming to the next row
  #layer;
  #arrows;
  #stopListening = () => {};

  constructor({ game }) {
    super();
    this.#game = game;
    const { chart } = game;
    this.#chapter = chart.chapter ?? chart.chapters.at(-1);
  }

  get holds() {
    return true;
  }

  open() {
    this.#stopListening = listenToScroll((pixels) => this.#pull(pixels), () => this.active);
    this.#layer = this.openWindow(null, { z: Z });
    this.#arrows = this.addButtons(new Arrows(this, { turn: (step) => this.#turn(step), has: (step) => this.#neighbour(step) !== undefined, stay: 15 }));
    this.#arrows.open(ARROWS.window, ARROWS);
    this.#read();
    const { chart } = this.#game;
    const here = this.#rows.findIndex(({ step }) => step.key === chart.at);
    const index = here < 0 ? this.#rows.findLastIndex(({ visit }) => visit) : here;
    this.#reveal(index);
    this.choose({
      name: 'Flowchart',
      items: this.#items,
      index,
      wrap: false,
      light: (at) => {
        if (at >= 0 && this.#reveal(at)) this.choice?.change();
        this.#write(at);
      },
      turn: (step) => this.#turn(step),
      pick: (at) => this.#ask(this.#rows[at].step),
      cancel: () => this.close(),
      back: BACK,
    });
  }

  close(how) {
    if (!this.isOpen) return;
    this.#stopListening();
    super.close(how);
  }

  // The chapters

  #neighbour(step) {
    const { chapters } = this.#game.chart;
    return chapters[chapters.indexOf(this.#chapter) + step];
  }

  #turn(step) {
    const chapter = this.#neighbour(step);
    if (chapter === undefined) return;
    this.#chapter = chapter;
    this.#arrows.light(step);
    this.#arrows.change();
    this.desk.play(SOUNDS.move);
    this.#read();
    this.#first = 0;
    this.choice.change({ items: this.#items, index: 0 });
    this.desk.tell(this.#name);
  }

  get #name() {
    return this.#game.extras.chapters[this.#chapter];
  }

  #read() {
    this.#way = 0;
    this.#rows = this.#game.chart.stepsOf(this.#chapter).map((row) => {
      const options = optionsOf(row);
      return { ...row, title: titleOf(row), options, height: heightOf({ options }) };
    });
  }

  // What is in view: whole steps only

  /** The number after that of the last row in view. */
  #endFrom(first) {
    let end = first;
    for (let y = PANEL.top; end < this.#rows.length; end += 1) {
      y += this.#rows[end].height;
      if (y > PANEL.bottom) break;
    }
    return Math.max(end, first + 1);
  }

  /** With this row first the last one is in view. */
  get #lastFirst() {
    let first = this.#rows.length - 1;
    while (first > 0 && this.#endFrom(first - 1) === this.#rows.length) first -= 1;
    return first;
  }

  /** Brings a row into view, with the one before and after it if there is room. Gives true if something moved. */
  #reveal(index) {
    const before = this.#first;
    this.#first = Math.min(this.#first, Math.max(0, index - 1), this.#lastFirst);
    const last = Math.min(index + 1, this.#rows.length - 1);
    while (this.#first < index && this.#endFrom(this.#first) <= last) this.#first += 1;
    return this.#first !== before;
  }

  #topOf(index) {
    return this.#rows.slice(this.#first, index).reduce((y, { height }) => y + height, PANEL.top);
  }

  /** Those out of sight have no box, and so no button. */
  get #items() {
    return this.#rows.map(({ step, visit, title, height }, i) => ({
      label: title,
      gloss: visit ? 'Go back to this point' : 'Not reached yet',
      disabled: !visit,
      step,
      box: () => {
        if (i < this.#first || i >= this.#endFrom(this.#first)) return null;
        const top = this.#topOf(i);
        return [FRAME.left, top, FRAME.right, top + height];
      },
    }));
  }

  #pull(pixels) {
    let first = this.#first;
    this.#way += pixels;
    while (first > 0 && this.#way >= this.#rows[first - 1].height / 2) {
      first -= 1;
      this.#way -= this.#rows[first].height;
    }
    while (first < this.#lastFirst && -this.#way >= this.#rows[first].height / 2) {
      this.#way += this.#rows[first].height;
      first += 1;
    }
    if (first === 0) this.#way = Math.min(this.#way, 0);
    if (first === this.#lastFirst) this.#way = Math.max(this.#way, 0);
    if (first === this.#first || !this.choice) return;
    this.#first = first;
    // The cursor stays in view, and so far from the edge that it doesn't move the rows again.
    const end = this.#endFrom(first);
    const [from, to] = [first === 0 ? 0 : first + 1, end === this.#rows.length ? end - 1 : end - 2];
    this.choice.change({ index: Math.max(from, Math.min(this.choice.index, Math.max(from, to))) });
  }

  // The drawing

  #write(chosen) {
    const layer = this.#layer;
    for (const id of layer.areas.keys()) layer.setText(id, null);
    const line = (place) => ({ image: null, z: 8, alpha: 1, ...place });
    const pictures = [{ image: null, ...SHADE }];
    const write = (id, place, text, color = WHITE) => {
      layer.addArea(id, { line: STEP.line, ...place, color });
      layer.setText(id, text);
    };
    write('head', { x: HEAD.x, y: HEAD.y, size: HEAD.size }, t('フローチャート'), CHOSEN);
    write('chapter', { x: HEAD.x, y: HEAD.below, size: HEAD.small, room: 560 }, t(this.#name));
    const end = this.#endFrom(this.#first);
    for (let i = this.#first; i < end; i += 1) {
      const { visit, title, options, height } = this.#rows[i];
      const top = this.#topOf(i);
      const middle = top + STEP.least / 2;
      if (i === chosen) pictures.push(line({ x: (FRAME.left + FRAME.right) / 2, y: top + height / 2, width: FRAME.right - FRAME.left, height: height - 2, alpha: FRAME.alpha, shade: 1, z: 12 }));
      const [from, to] = [i === 0 ? middle : top, i === this.#rows.length - 1 ? middle : top + height];
      if (to > from) pictures.push(line({ x: SPINE.x, y: (from + to) / 2, width: SPINE.width, height: to - from, shade: SPINE.shade }));
      pictures.push(line({ x: SPINE.x, y: middle, width: MARK.size, height: MARK.size, shade: visit ? MARK.known : MARK.unknown, z: 6 }));
      write(`title ${i}`, { x: TITLE.x, y: middle - TITLE.size / 2, size: TITLE.size, room: options.length ? TITLE.room : 520 }, title, i === chosen ? CHOSEN : visit ? WHITE : GREY);
      if (!options.length) continue;
      const first = middle;
      const last = first + (options.length - 1) * STEP.line;
      if (last > first) pictures.push(line({ x: JOINT.x, y: (first + last) / 2, width: 1, height: last - first, shade: JOINT.shade }));
      options.forEach((_, n) => pictures.push(line({ x: (JOINT.x + OPTION.x - 4) / 2, y: first + n * STEP.line, width: OPTION.x - 4 - JOINT.x, height: 1, shade: JOINT.shade })));
      write(`options ${i}`, { x: OPTION.x, y: first - OPTION.size / 2, size: OPTION.size, room: OPTION.room }, options);
    }
    layer.pictures = pictures;
  }

  // Back to a step

  #ask({ key }) {
    const game = this.#game;
    const isPlaying = game.story && !game.story.over;
    this.desk.open(new Question({
      text: 'ここからやり直しますか？',
      about: `Go back to this point?${isPlaying ? ' What is not saved is lost.' : ''}`,
      start: 'yes',
      z: Z - 100,
      holds: true,
      answer: (yes) => {
        if (yes && !game.jumpTo(key)) game.notify('この場面には戻れません');
      },
    }));
  }
}
