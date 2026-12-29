// The log 013: what was said so far, each line under its speaker's name. A line that is picked is said again.

import { isTranslated, quoteOf } from '../../engine/translation.mjs';
import { CHOSEN } from '../../engine/windows.mjs';
import { byId, placeOf, pointOf } from '../dom.mjs';
import { Screen } from './screen.mjs';

/** Rows that the panel has room for (0x2d02e0). In English they are further apart. */
const roomOf = () => (isTranslated() ? 14 : 17);
const TEXT = 300;
const EDGES = { left: 46, right: 566 }; // of the lines
/** `top` is its middle at the oldest line, `way` how far it goes down (0x2cfb90), `left` where its groove begins. */
const KNOB = { node: 500, top: 58, way: 364, half: 44, left: 576 };
const BACK = { x: 500, y: 461 }; // where the knob doesn't come
const TREMBLE = 8; // CSS pixels that a finger moves without scrolling
const WHEEL = { pixel: 1.25, line: 40 }; // pixels of the picture: a notch of the wheel moves most entries by one

/** Rows that an entry takes: the name and what was said. */
const rowsOf = ({ lines }) => lines.length + 1;

/** Which entries are on the panel, and which one is chosen. They are always whole, with a free row between them. */
export class LogView {
  /** `entries`: the story's `log`. The newest is chosen, at the bottom. */
  constructor(entries) {
    this.entries = entries;
    this.chosen = Math.max(0, entries.length - 1);
    this.first = this.chosen;
    while (this.first > 0 && this.#endFrom(this.first - 1) === entries.length) this.first -= 1;
    this.lastFirst = this.first;
  }

  #endFrom(first) {
    let end = first;
    for (let rows = 0; end < this.entries.length; end += 1) {
      rows += rowsOf(this.entries[end]);
      if (rows > roomOf()) break;
      rows += 1;
    }
    return end;
  }

  /** The number after that of the last entry in view. */
  get end() {
    return this.#endFrom(this.first);
  }

  /** The keys have gone to an entry next to the chosen one. The one behind it comes into view, too (0x2d0920, 0x2d0970). */
  moveTo(chosen) {
    const behind = Math.max(Math.min(chosen + Math.sign(chosen - this.chosen), this.entries.length - 1), 0);
    this.chosen = chosen;
    this.first = Math.min(this.first, behind);
    while (this.first < chosen && this.end <= Math.max(chosen, behind)) this.first += 1;
  }

  /** The panel moves, and takes the cursor along if it would go out of view. */
  scrollTo(first) {
    this.first = Math.min(Math.max(first, 0), this.lastFirst);
    this.chosen = Math.max(Math.min(this.chosen, this.end - 1), this.first);
  }
}

/** `game.menus.openLog()` opens it, and closes it again. */
export class LogScreen extends Screen {
  static windows = [13];

  #view;
  #window;
  #isStepping = false; // the keys are moving the cursor, and not the mouse
  #hasSpoken = false;
  #way = 0; // pixels that were scrolled without coming to the next entry
  #drag = null; // `{ id, start, y, grip, moves }` of a finger, or of the mouse on the way of the knob
  #wasDrag = false; // what follows as a click is none
  #listening;

  constructor({ game }) {
    super();
    this.game = game;
  }

  get holds() {
    return true;
  }

  get caption() {
    return this.#view.entries.length ? super.caption : 'Nothing has been said yet';
  }

  open() {
    this.#listen();
    this.#view = new LogView(this.game.story.log);
    this.#window = this.openWindow(13, { z: 590 });
    this.choose({
      name: 'Log',
      items: this.#items,
      index: this.#index,
      wrap: false,
      light: (index) => this.#light(this.#view.first + index),
      pick: () => {
        // The voice that the log has interrupted is not taken up again after this (0x2ba520).
        this.game.sound.voiceAgain(this.#view.entries[this.#view.chosen].voice);
        this.#hasSpoken = true;
        return false;
      },
      cancel: () => {
        this.close();
        return false; // silent, as in the original (0x2ba520)
      },
      back: BACK,
    });
  }

  close(how) {
    if (!this.isOpen) return;
    this.#listening.abort();
    byId('screen').style.touchAction = '';
    if (this.#hasSpoken) this.game.sound.stopVoice();
    super.close(how);
  }

  // What is on the panel

  get #index() {
    return this.#view.chosen - this.#view.first;
  }

  /** The entries in view, for the `choice`. */
  get #items() {
    const { entries, first, end } = this.#view;
    let rows = 0;
    return entries.slice(first, end).map((entry) => {
      const { speaker, lines, voice } = entry;
      const top = rows;
      rows += rowsOf(entry) + 1;
      return {
        label: quoteOf(speaker, lines.join('')),
        gloss: voice ? 'Hear it again' : undefined,
        disabled: !voice,
        box: () => {
          const { y } = this.#window.textPlace(TEXT);
          return [EDGES.left, y + top * this.#pitch, EDGES.right, y + (top + rowsOf(entry)) * this.#pitch];
        },
      };
    });
  }

  get #pitch() {
    return this.#window.areas.get(TEXT).line;
  }

  #light(chosen) {
    const view = this.#view;
    const { first } = view;
    if (this.#isStepping) view.moveTo(chosen);
    else view.chosen = chosen;
    if (view.first === first) this.#write();
    else {
      this.#show();
      this.desk.tell(this.#items[this.#index].label); // the focus may stay on the same button, with other words
    }
  }

  /** Other entries are in view. */
  #show() {
    this.#isStepping = false;
    this.choice.change({ items: this.#items, index: this.#index });
  }

  #write() {
    const { entries, first, end, chosen, lastFirst } = this.#view;
    this.#window.setText(TEXT, entries.slice(first, end).flatMap(({ speaker, lines }, i) => {
      const color = first + i === chosen ? CHOSEN : null;
      return [speaker, ...lines, ''].map((text) => ({ text, color }));
    }));
    if (lastFirst) this.#window.moveNode(KNOB.node, { y: (first / lastFirst - 1) * KNOB.way }); // in the file it is at the bottom
    else this.#window.hiddenNodes.add(KNOB.node);
  }

  update() {
    this.#isStepping = true;
    super.update();
    this.#isStepping = false;
  }

  // Wheel, finger and knob. They move the panel from entry to entry

  #scrollTo(first) {
    const before = this.#view.first;
    this.#view.scrollTo(first);
    if (this.#view.first !== before) this.#show();
  }

  /** Moves the text by pixels of the picture, down if they are positive, and leaves it at the nearest entry. */
  #pull(pixels) {
    const { entries, lastFirst } = this.#view;
    const heightOf = (number) => (rowsOf(entries[number]) + 1) * this.#pitch;
    let { first } = this.#view;
    this.#way += pixels;
    while (first > 0 && this.#way >= heightOf(first - 1) / 2) {
      first -= 1;
      this.#way -= heightOf(first);
    }
    while (first < lastFirst && -this.#way >= heightOf(first) / 2) {
      this.#way += heightOf(first);
      first += 1;
    }
    if (first === 0) this.#way = Math.min(this.#way, 0);
    if (first === lastFirst) this.#way = Math.max(this.#way, 0);
    this.#scrollTo(first);
  }

  /** The middle of the knob goes as near to `y` as it can. */
  #pullKnob(y) {
    this.#scrollTo(Math.round(((y - KNOB.top) / KNOB.way) * this.#view.lastFirst));
  }

  #listen() {
    this.#listening = new AbortController();
    const screen = byId('screen');
    screen.style.touchAction = 'pinch-zoom'; // or the browser would scroll the page instead
    const on = (type, act) => {
      screen.addEventListener(type, act, { capture: true, passive: false, signal: this.#listening.signal });
    };

    on('wheel', (event) => {
      if (event.ctrlKey || !this.active) return; // zooms the page, or is over a question
      event.preventDefault();
      this.#pull(-event.deltaY * (event.deltaMode ? WHEEL.line : WHEEL.pixel));
    });
    on('pointerdown', (event) => {
      if (!event.isPrimary || event.button) return;
      this.#wasDrag = false;
      this.#way = 0;
      if (!this.active) return;
      const { x, y } = placeOf(event);
      const { first, lastFirst } = this.#view;
      const isKnob = x > KNOB.left && lastFirst > 0;
      if (!isKnob && event.pointerType === 'mouse') return;
      event.stopPropagation(); // the cursor doesn't follow a finger that may be about to scroll. A tap is a click
      this.#drag = { id: event.pointerId, start: pointOf(event).y, y, moves: isKnob };
      if (!isKnob) return;
      const off = y - KNOB.top - (first / lastFirst) * KNOB.way;
      this.#drag.grip = Math.abs(off) < KNOB.half ? off : 0; // beside the knob: it comes to the hand
      screen.setPointerCapture(event.pointerId);
      this.#pullKnob(y - this.#drag.grip);
    });
    on('pointermove', (event) => {
      const drag = this.#drag;
      if (event.pointerId !== drag?.id) return;
      event.stopPropagation();
      if (!event.buttons || !this.active) { // it came up where nobody saw it, as over another window, or a question has come
        this.#wasDrag = drag.moves;
        this.#drag = null;
        return;
      }
      if (!drag.moves && Math.abs(pointOf(event).y - drag.start) > TREMBLE) {
        drag.moves = true;
        screen.setPointerCapture(event.pointerId);
      }
      if (!drag.moves) return;
      const { y } = placeOf(event);
      if (drag.grip === undefined) this.#pull(y - drag.y);
      else this.#pullKnob(y - drag.grip);
      drag.y = y;
    });
    const letGo = (event) => {
      if (event.pointerId !== this.#drag?.id) return;
      event.stopPropagation();
      this.#wasDrag = this.#drag.moves;
      this.#drag = null;
    };
    on('pointerup', letGo);
    on('pointercancel', letGo);
    on('click', (event) => {
      if (this.#wasDrag && event.detail) event.stopPropagation(); // with the keys a click has no `detail`
    });
  }
}
