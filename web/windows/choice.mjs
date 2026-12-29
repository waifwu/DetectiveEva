// Something to choose from: what almost every screen is made of. It joins the cursor of the keys with the buttons
// for mouse, touch, Tab and screen readers (`Hotspots`), lights what is chosen, makes the sounds, gives the English
// help, and adds a way back for those who have no keys.

import { Cursor } from '../../engine/cursor.mjs';
import { isTranslated, t } from '../../engine/translation.mjs';
import { CHOSEN, Window } from '../../engine/windows.mjs';
import { PLATE, colorPlate, shapePlate } from './plate.mjs';

/** The sounds of the menus: the cursor moves, something is picked, something is left, the file menu opens (0x2b2480). */
export const SOUNDS = { move: 77, confirm: 78, cancel: 79, files: 76 };

/**
 * The original plays them all at 1. With a mouse there are many more of them, so here they are softer, the cursor most of
 * all. The volume of the effects in the options comes on top.
 */
export const CLICK_VOLUME = 0.4;
const CURSOR_VOLUME = 0.3;

/** The cursor, the mouse or a finger comes to another item. */
export const soundCursor = (desk) => desk.play(SOUNDS.move, CURSOR_VOLUME);

/** Steps from the opening until something can be picked, so that a press for the line before can't pick it. */
export const GUARD = 15;

/** The plate that leads back stands before everything. In the original it is only a button of the pad. */
const BACK = {
  label: '戻る', gloss: 'Back', z: -400, size: 18, color: [1, 1, 1], width: 112, height: 30, place: { x: 572, y: 463 },
};

const STEPS = { up: [false, -1], down: [false, 1], left: [true, -1], right: [true, 1] };

/**
 * A screen makes one with `this.choose(options)`. The options:
 *
 * - `items`: `{ label, gloss, box, disabled, role, pressed, range }`. `label` is Japanese, `gloss` the English help,
 *   `box()` gives `[left, top, right, bottom]` in pixels of the picture, once the windows are open. A `disabled` one
 *   can be reached, but not picked. Without a box it is out of sight and can't be clicked. The rest is for the button, see `Hotspots`
 * - `light(index)`: shows where the cursor is. -1: nowhere, for a page while the cursor is on the tabs
 * - `pick(index)`: confirm or click. Give false if nothing happened: then there is no sound
 * - `cancel()`: the same for the way back. Without it there is none
 * - `index`: where it starts. `wrap` and `repeat` as for `Cursor`
 * - `sideways`: a row and not a list. `columns`: a grid, filled line by line. If places in it are free, every item has a
 *   `slot`: the number of its place
 * - `turn(step)`: the keys of the other direction, or in a grid the way out at the left or right side
 * - `edge(step)`: the way out at the ends, if it doesn't `wrap`
 * - `slide(index, value)`: a slider was moved
 * - `follow`: false if the mouse and the Tab key only show the help and don't move the cursor, as for tabs
 * - `back`: `{ x, y }`, the middle of the plate that leads back, if it is in the way at the lower right, or false
 * - `name`, `role`: of the group, for screen readers. `about`: the question in English, which stands before the help
 */
export class Choice {
  #screen;
  #desk;
  #options;
  #items;
  #index;
  #along;
  #across;
  #spots;
  #back = null; // the plate: its window and its button
  #age = 0;
  #shown = null; // for whom the buttons are there: 'active', 'reachable', or null
  #stale = false;
  #takesFocus = false;
  #pointed = null; // under the mouse, but without the cursor

  constructor(screen, options) {
    const { items, index = 0, wrap = true, repeat = true, cancel, back } = options;
    this.#screen = screen;
    this.#desk = screen.desk;
    this.#options = options;
    this.#along = new Cursor({ count: 0, wrap, repeat });
    this.#across = new Cursor({ count: 0, wrap: false, repeat });
    this.#spots = this.#openSpots();
    if (cancel && back !== false) this.#back = { plate: this.#openPlate(), spots: this.#openSpots() };
    this.change({ items, index });
  }

  get index() {
    return this.#index;
  }

  /** How many items there are. */
  get count() {
    return this.#items.length;
  }

  /** Other items, as on another page, or a cursor somewhere else. Without either: something about an item has changed. */
  change({ items = this.#items, index = this.#index } = {}) {
    const { columns, turn } = this.#options;
    this.#items = items;
    this.#index = index;
    this.#along.count = columns ? Math.ceil((this.#slotOf(items.length - 1) + 1) / columns) : items.length;
    this.#across.count = columns ?? (turn ? 1 : 0);
    this.#stale = true;
    this.#light();
  }

  /** The English help for the chosen one. */
  get caption() {
    return this.#age < GUARD ? '' : this.#say(this.#items[this.#index]);
  }

  /** The help for what is only under the mouse, or null. */
  get hint() {
    if (this.#pointed === null) return null;
    return this.#pointed === 'back' ? BACK.gloss : this.#say(this.#items[this.#pointed]);
  }

  #say(item) {
    const { about } = this.#options;
    // In English mode the game says some of it itself. Then there is nothing to add.
    const isSaid = isTranslated() && !about && item?.label && t(item.label) === item.gloss;
    return isSaid ? '' : [about, item?.gloss].filter(Boolean).join(' ');
  }

  /** It takes input now. */
  get #live() {
    return this.#age >= GUARD && this.#screen.reachable && this.#screen.settled;
  }

  // The cursor

  #light() {
    const { active, reachable } = this.#screen;
    this.#options.light?.(active || !reachable ? this.#index : -1);
  }

  /** The number of its place in a grid. */
  #slotOf(index) {
    return this.#items[index]?.slot ?? index;
  }

  /** The item at a place in a grid. Where a line is not full, it is the last one before that. */
  #itemAt(slot) {
    return this.#items.findLastIndex((_, index) => this.#slotOf(index) <= slot);
  }

  #move(index) {
    if (index === this.#index) return;
    this.#index = index;
    this.#stale = true;
    this.#light();
    soundCursor(this.#desk);
  }

  /** Every step. The screen does it by itself for its `choice`. */
  update() {
    const { columns, turn, edge } = this.#options;
    if (this.#screen.ready) this.#age += 1;
    const live = this.#live && this.#screen.active;
    const slot = this.#slotOf(this.#index);
    this.#along.index = columns ? Math.floor(slot / columns) : this.#index;
    this.#across.index = columns ? slot % columns : 0;
    const [along, across] = [this.#along.update(live), this.#across.update(live)];
    if (along === 'moved' || across === 'moved') {
      this.#move(columns ? this.#itemAt(this.#along.index * columns + this.#across.index) : this.#along.index);
    }
    if (along === 'end') edge?.(this.#along.heading);
    if (across === 'end') turn?.(this.#across.heading);
    if (this.#screen.isOpen) this.#show();
  }

  /** A key of the desk. Gives false if it means nothing here. */
  press(key) {
    const { cancel } = this.#options;
    if (key === 'cancel' && !cancel) return false;
    if (key in STEPS) {
      const [isSideways, step] = STEPS[key];
      this.#cursor(isSideways).press(step);
      this.#takesFocus = true; // it may be on a button below the picture
    } else if (this.#live) {
      if (key === 'cancel') this.#cancel();
      else this.#pick();
    }
    return true;
  }

  release(key) {
    if (!(key in STEPS)) return;
    const [isSideways, step] = STEPS[key];
    this.#cursor(isSideways).release(step);
  }

  #cursor(isSideways) {
    const { sideways = false, columns } = this.#options;
    return isSideways === (sideways && !columns) ? this.#along : this.#across;
  }

  #pick() {
    const item = this.#items[this.#index];
    if (!item || item.disabled) return;
    if (this.#options.pick(this.#index) !== false) this.#desk.play(SOUNDS.confirm);
  }

  #cancel() {
    if (this.#options.cancel() !== false) this.#desk.play(SOUNDS.cancel);
  }

  // Mouse, touch, Tab and screen reader

  #openSpots() {
    return this.#desk.openSpots({
      onpoint: (id) => this.#point(id),
      onleave: () => { this.#pointed = null; },
      onpick: (id) => this.#click(id),
      onslide: (id, value) => this.#slide(id, value),
    });
  }

  #point(id) {
    if (!this.#live) return;
    if (id === 'back' || this.#options.follow === false) {
      this.#pointed = id;
      return;
    }
    this.#pointed = null;
    if (!this.#screen.active) this.#screen.enter();
    this.#move(id);
  }

  #click(id) {
    if (!this.#live) this.#screen.hurry();
    else if (id === 'back') this.#cancel();
    else {
      this.#goTo(id);
      this.#pick();
    }
  }

  #slide(id, value) {
    if (!this.#live) return;
    this.#goTo(id);
    this.#options.slide(id, value);
  }

  #goTo(id) {
    if (!this.#screen.active) this.#screen.enter();
    if (id !== this.#index) this.change({ index: id });
  }

  /** The buttons come once the windows are in their places, and stay while a page turns. */
  #show() {
    const { active, reachable } = this.#screen;
    const isThere = !this.#desk.hidden && (this.#shown !== null || this.#live);
    const state = isThere && reachable ? (active ? 'active' : 'reachable') : null;
    if (this.#back) {
      this.#back.plate.hidden = this.#desk.hidden || !reachable;
      const isLit = this.#pointed === 'back' || this.#back.spots.focusedId === 'back';
      colorPlate(this.#back.plate, BACK.label, isLit ? CHOSEN : BACK.color);
    }
    if (state !== this.#shown) {
      if (!state) this.#hide();
      if (state === 'active') this.#takesFocus = true;
      this.#shown = state;
      this.#stale = true;
      this.#light();
    }
    if (!state || !(this.#stale || this.#takesFocus)) return;
    const { name, role } = this.#options;
    this.#spots.show(
      this.#items.map(({ box, ...item }, id) => ({ ...item, id, box: box(), current: id === this.#index }))
        .filter(({ box }) => box),
      { name, role, focus: this.#takesFocus },
    );
    this.#back?.spots.show([{ id: 'back', label: BACK.label, gloss: BACK.gloss, box: this.#backBox }]);
    this.#stale = false;
    this.#takesFocus = false;
  }

  #hide() {
    this.#shown = null;
    this.#pointed = null;
    this.#spots.hide();
    this.#back?.spots.hide();
  }

  /** The screen does it when it closes, or makes another choice. */
  close({ atOnce = false } = {}) {
    this.#hide();
    if (!this.#back) return;
    this.#back.plate.instant ||= atOnce;
    this.#back.plate.close();
  }

  // The way back

  get #backBox() {
    const { x, y } = this.#options.back ?? BACK.place;
    const { width, height } = BACK;
    return [x - width / 2, y - height / 2, x + width / 2, y + height / 2];
  }

  /** Not one of the screen's own windows, for those are what the input waits for. */
  #openPlate() {
    const { label, z, size, width, height, place } = BACK;
    const plate = new Window(PLATE, this.#desk.assets, { z, instant: this.#desk.calm }).open();
    shapePlate(plate, { text: label, size, width, height, ...(this.#options.back ?? place) });
    this.#desk.add(plate, { hides: true });
    return plate;
  }
}
