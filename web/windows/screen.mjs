// A screen is what the desk shows: the list of evidence, the pause menu, a question. It is a small class, for example:
//
//   export class Hello extends Screen {
//     static windows = [40];                       // files that are loaded early
//     constructor({ done }) { super(); this.done = done; }
//     open() {
//       const list = this.openWindow(40, { z: 600 });
//       this.choose({                              // see choice.mjs
//         items: ['はい', 'いいえ'].map((label, i) => ({ label, box: () => list.rowBox(i) })),
//         light: (index) => list.setList(['はい', 'いいえ'], index),
//         pick: (index) => { this.close(); this.done(index); },
//       });
//     }
//   }
//   game.desk.open(new Hello({ done: console.log }));

import { Window } from '../../engine/windows.mjs';
import { Choice } from './choice.mjs';

/**
 * Make a class of your own from it. The desk calls `open`, then `update` 60 times a second, `press` and `release` with
 * `up down left right confirm cancel`, and `click` and `point` with pixels of the picture.
 */
export class Screen {
  /** Numbers of the windows it opens, so that their files are there in time. */
  static windows = [];

  /** Answers a request of the story. The story goes on as soon as `answer` is called. */
  static ask({ game, request, answer }) {
    return game.desk.open(new this({ game, request, answer }));
  }

  #buttons = [];

  /** Set by the desk while the screen is open. */
  desk = null;
  /** What `choose` made, if something can be chosen now. */
  choice = null;
  /** Its windows that were opened with `openWindow`. */
  windows = [];

  /** Opens the windows. Everything that can change has to be set up here, for a screen may be opened again. */
  open() {}

  /** Says no while the screen only shows something. The input then goes to the one below, or to the story. */
  get wantsInput() {
    return true;
  }

  /** Whether the story stands still behind it, with its voices and effects. The music goes on. */
  get holds() {
    return false;
  }

  /** False if it shows no words, or writes them in every step. Then it can stay when the language changes. */
  get hasWords() {
    return true;
  }

  /** The English help, see `caption` of the desk. */
  get caption() {
    return this.choice?.caption ?? '';
  }

  /** The help for what is under the mouse and hasn't the cursor, or null. */
  get hint() {
    return [...this.choices, ...this.#buttons].find(({ hint }) => hint)?.hint ?? null;
  }

  get isOpen() {
    return this.desk !== null;
  }

  /** It has the input now. */
  get active() {
    return this.isOpen && this.desk.active === this;
  }

  /** Whether the mouse, a finger or the Tab key reaches it. More than `active` only for a frame and its page. */
  get reachable() {
    return this.active;
  }

  /** Something in it was pointed at or picked while it was reachable, but not active. */
  enter() {}

  /** All its windows are in their places. */
  get settled() {
    return this.windows.every((window) => window.settled || !window.isOpen);
  }

  /** The files of its windows are there. */
  get ready() {
    return this.isOpen && this.desk.ready && this.windows.every((window) => window.ready);
  }

  /**
   * Opens window `n` and keeps it until the screen closes. Without a number it is a bare layer for text and pictures.
   * `z`, `x` and `y` are its place, `enter` and `idle` the clips if they are not 1 and 2, and `hides` makes it go away
   * with the W key.
   */
  openWindow(n, { enter, idle, hides = false, ...place } = {}) {
    const window = new Window(n, this.desk.assets, { instant: this.desk.calm, ...place }).open({ enter, idle });
    this.desk.add(window, { hides });
    this.windows.push(window);
    return window;
  }

  /** Has something chosen: makes a `Choice`, which gets the input from now on, instead of the one before. */
  choose(options) {
    this.choice?.close();
    this.choice = new Choice(this, options);
    return this.choice;
  }

  /** Every `Choice` it has. Only the one of `choice` gets the keys. */
  get choices() {
    return this.choice ? [this.choice] : [];
  }

  /** Takes in more to click than the choice: `Buttons` or `Arrows`, see buttons.mjs. Returns them. */
  addButtons(buttons) {
    this.#buttons.push(buttons);
    return buttons;
  }

  update() {
    for (const choice of this.choices) choice.update();
    for (const buttons of this.#buttons) buttons.update();
  }

  /** Gives false if the key means nothing here. */
  press(key) {
    return this.choice?.press(key) ?? false;
  }

  release(key) {
    for (const choice of this.choices) choice.release(key);
  }

  /** The opening of its windows, or the turning of a page, ends at once. */
  hurry() {
    for (const window of this.windows) window.finish();
  }

  /** A click or tap beside everything that can be picked. */
  click() {
    this.hurry();
  }

  /** The mouse or a finger is here, on something or not. */
  point() {}

  /**
   * From now on it gets no input. The windows close by themselves, `atOnce` or with their closing clip. `reopens`: only
   * to be opened again in the next moment, see `Desk.reopen`.
   */
  close({ atOnce = false } = {}) {
    if (!this.isOpen) return;
    for (const choice of this.choices) choice.close({ atOnce });
    this.choice = null;
    for (const buttons of this.#buttons) buttons.hide();
    this.#buttons = [];
    for (const window of this.windows) {
      if (atOnce) window.instant = true;
      window.close();
    }
    this.windows = [];
    this.desk.drop(this);
    this.desk = null;
  }
}
