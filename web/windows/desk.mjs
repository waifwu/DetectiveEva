// The desk holds the game's drawn windows: a stack of screens, the steps of their windows, who gets a key,
// and the change to the plain menus when they can't be drawn. It has no page of its own, so it runs in tests.
// What a screen is, and how to make one, stands in screen.mjs.

import { Window, WindowSet } from '../../engine/windows.mjs';
import { CLICK_VOLUME } from './choice.mjs';

const PATIENCE = 300; // pictures without the graphics card until it counts as gone for good
const SETTLING = 3; // steps in which a screen that opens at once gets its windows and what can be chosen

/**
 * - `assets`: where the files come from
 * - `openView()`: makes the `WindowView`, or throws if the browser can't draw it. Null: plain from the start
 * - `openSpots(on)`: makes a group of `Hotspots`
 * - `tell(text)`: has a screen reader say something
 * - `sound()`: the page's `Sound`, or null while there is none
 * - `isCalm()`: the player wants less motion
 * - `onplain()`: the windows can't be drawn (any more). By then the desk is empty
 */
export class Desk {
  #view = null;
  #ready = false;
  #on;
  #screens = [];
  #windows = new WindowSet();
  #hiding = new WeakSet(); // windows that go away with the W key
  #hidden = false;
  #atOnce = false; // screens are opened anew
  #pressed = new Map(); // by key: the screen that knows it is down
  #dark = 0;

  /** False if the page has to use its plain menus. */
  working = false;
  /** What goes out of focus, `{ level, z }`, see `WindowView.draw`. */
  soft = null;

  constructor({ assets, openView, openSpots, tell, sound, isCalm, onplain }) {
    this.assets = assets;
    this.openSpots = openSpots;
    this.tell = tell;
    this.#on = { sound, isCalm, onplain };
    if (!openView) return;
    try {
      this.#view = openView();
    } catch (error) {
      console.warn(`The game's windows can't be drawn: ${error.message}. The plain menus take their place.`);
      return;
    }
    this.working = true;
    this.#view.ready.then((missing) => {
      if (missing.length) this.#giveUp(`the pictures ${missing.join(', ')} are missing`);
      else this.#ready = true;
    });
  }

  /** The pictures of the windows are there. Before that nothing opens, and nothing gets input. */
  get ready() {
    return this.#ready;
  }

  get calm() {
    return this.#atOnce || this.#on.isCalm();
  }

  /** Loads the files of windows ahead of time. Gives a promise for each file, and one for the pictures of all windows. */
  prepare(numbers) {
    if (!this.working) return [];
    for (const n of numbers) new Window(n, this.assets); // asking for them is enough
    return [this.#view.ready, ...this.assets.coming];
  }

  // The screens

  /** Puts a screen on top of the others. Returns it. If the windows were hidden, it brings them back. */
  open(screen) {
    this.releaseAll();
    this.hidden = false;
    this.#screens.push(screen);
    screen.desk = this;
    this.#dare(() => screen.open());
    return screen;
  }

  /** The open screen of a class, if there is one. */
  find(type) {
    return this.#screens.find((screen) => screen instanceof type) ?? null;
  }

  /** The screen that gets the input: the topmost one that wants it. */
  get active() {
    return this.#screens.findLast(({ wantsInput }) => wantsInput) ?? null;
  }

  /** The story has to stand still. */
  get holds() {
    return this.#screens.some(({ holds }) => holds);
  }

  /** Closes everything at once. */
  clear() {
    this.releaseAll();
    for (const screen of [...this.#screens]) screen.close({ atOnce: true });
    this.#windows.clear();
    this.soft = null;
    this.#hidden = false;
  }

  /**
   * The language has changed: opens all screens with words anew, each where it is. They are there at once, with the cursor
   * where it was. The painted words and pictures follow.
   */
  reopen() {
    if (!this.working) return;
    this.#view.changeLanguage();
    this.releaseAll();
    const screens = this.#screens.filter(({ hasWords }) => hasWords);
    const cursors = screens.map(({ choice }) => ({ index: choice?.index, count: choice?.count }));
    this.#atOnce = true;
    for (const screen of screens.toReversed()) screen.close({ atOnce: true, reopens: true });
    this.#windows.update(); // those that were closed are gone
    const others = new Set(this.#windows);
    for (const screen of screens) if (!screen.isOpen) this.open(screen); // some open others that belong to them
    for (let i = 0; i < SETTLING; i += 1) this.update();
    this.#atOnce = false;
    if (!this.calm) for (const window of this.#windows) if (!others.has(window)) window.instant = false;
    screens.forEach(({ choice }, i) => {
      const { index, count } = cursors[i];
      if (count && choice?.count === count) choice.change({ index });
    });
  }

  /** For `Screen` and `Choice`: takes in a window that is open, and drops it once it is gone. */
  add(window, { hides }) {
    this.#windows.add(window);
    if (!hides) return;
    this.#hiding.add(window);
    window.hidden = this.#hidden;
  }

  /** For `Screen`: it has closed. */
  drop(screen) {
    this.#screens = this.#screens.filter((one) => one !== screen);
  }

  // Input

  /** Gives false if nobody has a use for the key. */
  press(key) {
    if (this.#hidden) {
      this.hidden = false;
      return true;
    }
    const { active } = this;
    if (!active) return false;
    if ((key === 'confirm' || key === 'cancel') && !active.settled) {
      active.hurry();
      return true;
    }
    this.#pressed.set(key, active);
    return active.press(key);
  }

  release(key) {
    this.#pressed.get(key)?.release(key);
    this.#pressed.delete(key);
  }

  releaseAll() {
    for (const key of [...this.#pressed.keys()]) this.release(key);
  }

  /** A click on the picture, not on a hotspot, in pixels of the picture. Gives false if nobody has a use for it. */
  click(x, y) {
    const { active } = this;
    if (this.#hidden) this.hidden = false;
    else if (!active) return false;
    else active.click(x, y);
    return true;
  }

  /** The mouse or a finger moves over the picture. */
  point(x, y) {
    if (!this.#hidden) this.active?.point(x, y);
  }

  /** The windows of the story are out of the way (0x2c3f70). Any key or click brings them back. */
  get hidden() {
    return this.#hidden;
  }

  set hidden(hidden) {
    if (hidden === this.#hidden) return; // a window can be hidden for a reason of its own
    this.#hidden = hidden;
    for (const window of this.#windows) if (this.#hiding.has(window)) window.hidden = hidden;
  }

  // The clock

  /** 60 times a second, after the story's own step, and also while that stands still. */
  update() {
    if (!this.#ready || !this.working) return;
    this.#dare(() => {
      this.#windows.update();
      for (const { n, missing } of this.#windows) if (missing) throw new Error(`files of window ${n} are missing`);
      for (const screen of [...this.#screens]) if (screen.isOpen) screen.update();
    });
  }

  /** Once for every picture. */
  draw() {
    if (!this.working) return;
    this.#dark = this.#view.lost ? this.#dark + 1 : 0;
    this.#dare(() => {
      if (this.#dark > PATIENCE) throw new Error('the graphics card is gone');
      this.#view.draw(this.#windows, this.soft);
    });
  }

  /**
   * What the lit thing does, in English. What is under the mouse comes before what has the cursor. The page doesn't show
   * it: tests read it, and screen readers get it from the hotspots.
   */
  get caption() {
    if (this.#hidden) return '';
    return this.#screens.find(({ hint }) => hint)?.hint ?? this.active?.caption ?? '';
  }

  /** An error in a screen must not end the story: the plain menus can go on with it. */
  #dare(action) {
    try {
      action();
    } catch (error) {
      this.#giveUp(error.message, error);
    }
  }

  #giveUp(reason, ...details) {
    console.warn(`The game's windows can't be drawn: ${reason}. The plain menus take their place.`, ...details);
    this.clear();
    this.working = false;
    this.#on.onplain();
  }

  // Sound

  /** One of `SOUNDS`, or any other effect. Silent as long as the browser allows no sound. */
  play(n, volume = CLICK_VOLUME) {
    this.#on.sound()?.effect({ n, volume, menu: true });
  }
}
