// A picture of the gallery on the whole screen, and the arrows 033 beside a tall one (0x359800).

import { FADE, approach, within } from './motion.mjs';
import { Screen } from './screen.mjs';

const SCREEN = { width: 640, height: 480 };
const SMALL = { height: 110, scale: 2 }; // thumbnails, and the pictures of evidence
const SLIDE = { byKey: 5, most: 20 }; // pixels in a step
const ARROWS_STAY = 300; // steps after the last movement
const LOOSE = 8; // pixels the mouse has to move before it leads the picture again
const BACK_BESIDE_ARROW = { x: 508, y: 463 };

/** Lies over everything else, and is its own button. `picture` is an `Enlarged`. */
export class PictureScreen extends Screen {
  #picture;
  #layer;
  #ground; // black, for what doesn't fill the screen
  #told = '';
  #isLeaving = false;

  // Only for a tall one:
  #arrows = null; // window 033 shows where there is more
  #goal = 0; // where it moves to
  #held = 0; // the key that moves it: -1 up, 1 down
  #pointer = null; // where the mouse or a finger was last
  #resting = null; // where it was when something else moved the picture, or Infinity while it leads
  #stay = 0; // steps until the arrows go

  constructor(picture) {
    super();
    this.#picture = picture;
  }

  open() {
    this.#layer = this.openWindow(null, { z: -110 }); // over the arrows of the shelf
    this.#layer.pictures = [this.#takePicture()];
    this.#ground = { x: SCREEN.width / 2, y: SCREEN.height / 2, z: 0, ...SCREEN, alpha: 0 };
    this.openWindow(null, { z: -109 }).pictures = [this.#ground];
    this.desk.tell(this.#picture.name);
  }

  #takePicture() {
    return { image: this.#picture.handle, x: SCREEN.width / 2, z: 0, alpha: 0 };
  }

  /** While it fades away the shelf has the input again. */
  get wantsInput() {
    return !this.#isLeaving;
  }

  get caption() {
    const { status, name, versions, spare } = this.#picture;
    if (status) return status;
    if (spare) return `${name}. Move up or down to see the rest.`;
    return versions > 1 ? `${name}. Press for the next one.` : name;
  }

  /** What can be done with it is known once it is there: only then its height is. */
  #offer() {
    const { versions, spare } = this.#picture;
    const box = () => [0, 0, SCREEN.width, SCREEN.height];
    let items = [];
    if (versions > 1) items = [{ label: '次の絵', gloss: 'Next version', box }];
    if (spare) {
      items = [{ label: '続き', gloss: 'The rest of the picture', box }];
      this.#arrows = this.openWindow(33, { z: -150, x: 50 }); // at the right edge
      this.#stay = ARROWS_STAY;
    }
    this.choose({
      name: 'Picture',
      items,
      pick: () => (spare ? this.#toOtherEnd() : this.#turn()),
      cancel: () => this.#leave(),
      back: spare ? BACK_BESIDE_ARROW : undefined,
    });
  }

  /** The next version comes over the old one. */
  #turn() {
    const { pictures } = this.#layer;
    if (pictures.length > 1) return false; // one after the other
    this.#picture.turn();
    pictures.push(this.#takePicture());
    this.desk.tell(this.#picture.name);
    return true;
  }

  // A tall picture

  /** For a click, a tap or the confirm key. */
  #toOtherEnd() {
    const { down, spare } = this.#picture;
    this.#goal = down < spare / 2 ? spare : 0;
    this.#resting = this.#pointer;
  }

  /** The mouse or a finger leads it, from its top to its end. One that lies still doesn't. */
  point(x, y) {
    this.#pointer = y;
    this.#resting ??= y;
    if (!this.#arrows || Math.abs(y - this.#resting) < LOOSE) return;
    this.#resting = Infinity;
    this.#goal = this.#picture.downAt(y / SCREEN.height);
    this.#stay = ARROWS_STAY;
  }

  press(key) {
    if (key === 'up' || key === 'down') {
      this.#held = key === 'up' ? -1 : 1;
      this.#resting = this.#pointer;
    } else super.press(key);
    return true; // while it loads, too
  }

  release(key) {
    if ((key === 'up' && this.#held < 0) || (key === 'down' && this.#held > 0)) this.#held = 0;
    super.release(key);
  }

  #move() {
    const picture = this.#picture;
    if (this.#held) this.#goal = within(picture.down + this.#held * SLIDE.byKey, picture.spare);
    this.#stay -= 1;
    if (this.#goal !== picture.down) {
      picture.slide(approach(picture.down, this.#goal, this.desk.calm ? picture.spare : SLIDE.most));
      this.#stay = ARROWS_STAY;
    }
    this.#arrows.hidden = this.#stay <= 0;
    this.#arrows.lit = new Set([...(picture.down > 0 ? [100] : []), ...(picture.down < picture.spare ? [101] : [])]);
  }

  // Every step

  update() {
    const picture = this.#picture;
    picture.update();
    const { handle, status, spare } = picture;
    if (!this.#isLeaving) {
      const isLate = spare > 0 && !this.#arrows; // it came after the page had said that it's loading
      if (!this.choice ? handle.ready || status : isLate) this.#offer();
      if (this.#arrows) this.#move();
    }
    super.update();
    if (status !== this.#told) {
      this.#told = status;
      this.desk.tell(status);
    }
    this.#fade();
  }

  #fade() {
    const { pictures } = this.#layer;
    const top = pictures.at(-1);
    const step = this.desk.calm ? 1 : 1 / FADE;
    if (this.#isLeaving) {
      top.alpha = approach(top.alpha, 0, step);
      this.#ground.alpha = top.alpha;
      if (top.alpha === 0) this.close({ atOnce: true });
      return;
    }
    const { ready, width, height } = top.image;
    if (!ready) return;
    const isLow = height < SCREEN.height - 1; // some lack the last line. Only what was cut is lower: that is in the middle
    const scale = height <= SMALL.height ? SMALL.scale : 1;
    top.height = isLow ? height * scale : Math.max(SCREEN.height, height);
    if (isLow) top.width = width * scale;
    top.y = Math.max(SCREEN.height, height) / 2 - this.#picture.down;
    top.alpha = approach(top.alpha, 1, step);
    this.#ground.alpha = Math.max(this.#ground.alpha, top.alpha);
    if (isLow && pictures.length > 1) pictures[0].alpha = 1 - top.alpha; // it would show at the sides of the new one
    if (top.alpha === 1) pictures.splice(0, pictures.length - 1);
  }

  #leave() {
    this.#isLeaving = true;
    this.choice.close();
    this.choice = null;
    if (this.#arrows) this.#arrows.hidden = true;
    this.#layer.pictures = [this.#layer.pictures.at(-1)];
  }
}
