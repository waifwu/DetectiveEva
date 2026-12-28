// A desk without a page, for tests of the drawn screens: it shows nothing, but says what could be clicked, the help,
// and what sounds were made.

import assert from 'node:assert/strict';

import { Desk } from '../web/windows/desk.mjs';
import { createAssets } from './assets.mjs';

const assets = createAssets();

const nextTurn = () => new Promise((resolve) => { setImmediate(resolve); });

/** Stands in for `Hotspots`. */
class Spots {
  items = [];
  options = {};
  /** How often it has asked for the focus. */
  focused = 0;

  constructor(on, groups) {
    this.on = on;
    this.groups = groups;
  }

  show(items, options = {}) {
    Object.assign(this, { items, options });
    if (options.focus) this.focused += 1;
    if (!this.groups.includes(this)) this.groups.push(this); // in the order of the Tab key
  }

  hide() {
    this.items = [];
  }
}

/**
 * Everything moves at once if `isCalm`. The other options are for tests of the desk itself: pictures of the windows that
 * are `missing`, what `draw` does, other `files`, and another `openView`. What comes back:
 *
 * - `desk`, `view`, `caption`, and `told`, the last thing a screen reader was given
 * - `sounds`: with 'plain' in it if the desk has given up. `takeSounds()` gives and empties it. A test may give its own
 *   list, to have other things in between. `volumes`: how loud each of them was the last time
 * - `groups`: the `Spots` that were shown, each with `items` and `on`
 */
export async function makeDesk({ isCalm = true, sounds = [], missing = [], draw = () => {}, files = assets, openView } = {}) {
  const page = { told: '', sounds, volumes: new Map(), groups: [], view: { ready: Promise.resolve(missing), lost: false, draw, changeLanguage() {} } };
  page.desk = new Desk({
    assets: files,
    openView: openView === undefined ? () => page.view : openView,
    openSpots: (on) => new Spots(on, page.groups),
    tell: (text) => { page.told = text; },
    sound: () => ({ effect: ({ n, volume }) => { sounds.push(n); page.volumes.set(n, volume); } }),
    isCalm: () => isCalm,
    onplain: () => sounds.push('plain'),
  });
  Object.defineProperty(page, 'caption', { get: () => page.desk.caption });
  await nextTurn(); // its pictures are there
  page.takeSounds = () => sounds.splice(0);

  /** For what has to move before the windows do. */
  page.before = () => {};
  /** Steps between a press or a click and the next one. */
  page.rest = 0;
  page.run = (steps = 1) => {
    for (let i = 0; i < steps; i += 1) {
      page.before();
      page.desk.update();
    }
  };
  /** Presses keys one after the other, each as long as a step. Gives what the desk says of the last one. */
  page.tap = (...keys) => keys.map((key) => {
    const used = page.desk.press(key);
    page.run();
    page.desk.release(key);
    page.run(page.rest);
    return used;
  }).at(-1);

  const all = () => page.groups.flatMap(({ items, on }) => items.map((item) => ({ ...item, item, on })));
  /** The Japanese labels of everything that can be clicked now. */
  page.shown = () => all().map(({ label }) => label);
  /** The same by its English help. */
  page.spots = () => new Map(all().map((spot) => [spot.gloss, spot]));
  /** One of them, by its label, its help, or how its label begins. */
  const find = (name) => all().find(({ label }) => label === name) ?? page.spots().get(name)
    ?? all().find(({ label }) => label?.startsWith(name)) ?? assert.fail(`no ${name} among ${page.shown()}`);
  /** The mouse or the focus gets there, and goes. `Hotspots` tells nothing of what is current already. */
  page.point = (name) => {
    const { id, item, on } = find(name);
    if (!item.current) on.onpoint(id, item);
    page.run();
  };
  page.leave = (name) => {
    const { id, item, on } = find(name);
    on.onleave(id, item);
    page.run();
  };
  page.click = (name) => {
    const { id, item, on } = find(name);
    on.onpick(id, item);
    page.run(1 + page.rest);
  };
  page.slide = (name, value) => {
    const { id, item, on } = find(name);
    on.onslide(id, value, item);
    page.run();
  };
  return page;
}
