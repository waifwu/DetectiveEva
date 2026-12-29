// A picture of the gallery on the whole screen: which version is up, and how far a tall one has moved.

import { threeDigits } from '../engine/digits.mjs';
import { within } from './windows/motion.mjs';

const SCREEN_HEIGHT = 480;
const EDGE = 0.1; // of the screen's height
const SLOW = 20; // steps a picture may take before the page says that it's loading

/** The gallery has numbers of event pictures. What was cut has other pictures, too, by their paths. */
export const pathOf = (picture) => (typeof picture === 'number' ? `cg/${threeDigits(picture)}` : picture);

/** A picture on the whole screen. `load(path)` gives its handle. `entry` is one of the gallery, or `{ name, pictures }`. Only one of them is taller than the screen. */
export class Enlarged {
  #load;
  #waited = 0;

  /** Which version is up. */
  at = 0;
  /** How far down a tall one has moved, in pixels. */
  down = 0;

  constructor(entry, load) {
    this.entry = entry;
    this.#load = load;
    this.#show(0);
  }

  #show(at) {
    const { pictures } = this.entry;
    const path = (i) => pathOf(pictures[i % pictures.length]);
    Object.assign(this, { at, down: 0, handle: this.#load(path(at)) });
    this.#waited = 0;
    this.#load(path(at + 1)); // so that it is there when it's wanted
  }

  /** The next version. After the last comes the first, also if the story has never shown some of them (0x359800). */
  turn() {
    this.#show((this.at + 1) % this.entry.pictures.length);
  }

  get versions() {
    return this.entry.pictures.length;
  }

  /** How much taller than the screen it is. Known once it has loaded. */
  get spare() {
    return Math.max(0, this.handle.height - SCREEN_HEIGHT);
  }

  slide(down) {
    this.down = within(down, this.spare);
  }

  /** Where a pointer leads it that is `part` of the way down the screen. A little before the edges it is at its ends. */
  downAt(part) {
    return this.spare * within((part - EDGE) / (1 - 2 * EDGE), 1);
  }

  /** Every step. */
  update() {
    this.#waited += 1;
  }

  /** What keeps it from showing, or '' if nothing does. */
  get status() {
    if (this.handle.missing) return 'This picture couldn\'t be loaded. Check the connection to the server.';
    return !this.handle.ready && this.#waited > SLOW ? 'Loading the picture.' : '';
  }

  get name() {
    const { entry: { number, name = `Picture ${number}` }, at, versions } = this;
    return `${name}${versions > 1 ? `, version ${at + 1} of ${versions}` : ''}`;
  }
}
