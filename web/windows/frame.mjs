// The frame with tabs, window 020: the file menu and EXTRA (0x34d440, 0x34dbc0, 0x34dd70). It covers the whole
// picture and comes and goes at once, only the page in it fades. The cursor is on the tabs or in the page; mouse,
// touch and the Tab key reach both.
//
// A page is a screen that knows its tab:
//
//   export class Volume extends Page {
//     static windows = [22, 26, 27];
//     static tab = { window: 22, label: '音量調節', gloss: 'Volume' };
//     open() {
//       const bars = this.openWindow(27, { z: 500 });
//       this.choose({ items, light, pick, cancel: () => this.back() });
//     }
//   }
//   desk.open(new Frame({ name: 'Options', pages: [new Volume(game), new Display(game)] }));
//
// `open` is called every time its tab is chosen, `close` when the cursor goes to another one. So what has to outlive
// that belongs into the object, and what belongs to the windows is made anew in `open`.

import { tabLabels } from '../../engine/window-labels.mjs';
import { SOUNDS } from './choice.mjs';
import { Screen } from './screen.mjs';

const Z = 500;
const HEADER = 100; // the node of a tab's plate
const TAB = { idle: 2, rise: 4, chosen: 5, fall: 6 }; // the clips of a tab

/** The frame stays where it is and has no other clips. */
const STILL = { enter: TAB.idle, idle: TAB.idle };

/** A page of a `Frame`. `this.frame` is there as long as it is open. */
export class Page extends Screen {
  /** `{ window, label, gloss }`. `isOurs`: the window is that of another tab, and gets the label as its word. */
  static tab = null;

  frame = null;

  get wantsInput() {
    return this.frame.isInside;
  }

  /** Also while the cursor is on the tabs. */
  get reachable() {
    return this.isOpen && this.frame.reachable;
  }

  enter() {
    this.frame.isInside = true;
  }

  /** The way out: to the tabs, or with only one tab out of the frame. Give this to the page's `choose` as `cancel`. */
  back() {
    this.frame.leavePage();
  }

  /** The way out works on every page, also while nothing in it can be chosen. */
  press(key) {
    if (super.press(key) || key !== 'cancel') return true;
    this.desk.play(SOUNDS.cancel);
    this.back();
    return true;
  }

  /** The frame has the plate that leads back, so a page has none. */
  choose(options) {
    return super.choose({ back: false, ...options });
  }
}

/**
 * - `pages`: the pages, from left to right. `start`: the number of the first one
 * - `inside`: the cursor starts in the page. With one page it always does
 * - `closed()`: the player has left it. Not called if the desk was cleared, as by loading a save
 * - `name`: for screen readers
 */
export class Frame extends Screen {
  static windows = [20];

  #pages;
  #at;
  #next = null; // the page that opens once the old one is gone
  #old = []; // the windows of the page before
  #tabs = [];
  #closed;
  #name;

  /** The cursor is in the page, and not on the tabs. */
  isInside;

  constructor({ pages, start = 0, inside = false, closed = () => {}, name }) {
    super();
    this.#pages = pages;
    this.#at = start;
    this.#closed = closed;
    this.#name = name;
    this.isInside = inside || pages.length === 1;
  }

  /** Behind the frame the story always stands still. */
  get holds() {
    return true;
  }

  /** The page that is open now. */
  get page() {
    return this.#pages[this.#at];
  }

  /** A tab was clicked. */
  enter() {
    this.isInside = false;
  }

  /** Nothing covers the frame and its page. */
  get reachable() {
    const { active } = this.desk ?? {};
    return this.isOpen && (active === this || active === this.page);
  }

  open() {
    this.openWindow(20, { z: Z, ...STILL });
    this.#tabs = this.#pages.map(({ constructor: { tab } }) => (
      this.openWindow(tab.window, { z: Z, ...STILL, words: tab.isOurs ? tabLabels(tab.label) : null })));
    this.#raise(this.#at);
    this.choose({
      name: this.#name,
      role: 'tablist',
      sideways: true,
      follow: false,
      index: this.#at,
      items: this.#pages.map(({ constructor: { tab } }, i) => ({
        label: tab.label, gloss: tab.gloss, role: 'tab', box: () => this.#tabs[i].restBox(HEADER),
      })),
      light: (index) => { if (index !== -1 && index !== this.#at) this.#turnTo(index); },
      pick: () => { this.isInside = true; },
      cancel: () => this.#leave(),
    });
    this.#openPage();
  }

  #raise(index) {
    this.#tabs[index].play(TAB.rise, { replace: true }).play(TAB.chosen, { loop: true });
  }

  #turnTo(index) {
    this.#tabs[this.#at].play(TAB.fall, { replace: true }).play(TAB.idle, { loop: true });
    this.#raise(index);
    this.#old = this.page.windows;
    this.page.close();
    this.#at = index;
    this.#next = this.page;
  }

  #openPage() {
    this.#next = null;
    this.page.frame = this;
    this.desk.open(this.page);
  }

  /** The cursor waits until the new page is there (0x34dd70). */
  get settled() {
    return super.settled && !this.#next && this.page.settled;
  }

  update() {
    if (this.#next && this.#old.every(({ gone }) => gone)) this.#openPage();
    super.update();
  }

  hurry() {
    super.hurry();
    for (const window of this.#old) window.finish();
    this.page.hurry();
  }

  /** For `Page.back`. */
  leavePage() {
    if (this.#pages.length > 1) this.isInside = false;
    else this.#leave();
  }

  #leave() {
    this.close({ atOnce: true });
    this.#closed();
  }

  close(how) {
    if (!this.isOpen) return;
    if (how?.atOnce) for (const window of this.#old) window.finish(); // a key for another menu came while the page turned
    this.page.close(how);
    super.close(how);
  }
}
