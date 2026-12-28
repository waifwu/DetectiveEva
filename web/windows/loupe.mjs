// The loupe 046 for examining a picture (0x2c6740). `Look` in ../look.mjs knows the point and what lies under it.
// It follows the arrow keys, the mouse and a finger, and shows a red mark where there is something to find.
// The original makes no sound here, and neither does this.

import { byId } from '../dom.mjs';
import { LOOK_SPEED, Look } from '../look.mjs';
import { GUARD } from './choice.mjs';
import { Screen } from './screen.mjs';

const STILL = { enter: 2, idle: 2 }; // it comes and goes at once and has no other clips
const PLAIN = new Set();
const MARKED = new Set([500]);

const WAYS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

/** `<looksel>`: `Look` answers for it. */
export class LoupeScreen extends Screen {
  static windows = [46];

  #options;
  #glass;
  #look;
  #held;
  #age;

  constructor({ game, request, answer }) {
    super();
    this.#options = { story: game.story, request, answer };
  }

  open() {
    const { answer, ...options } = this.#options;
    this.#held = new Set();
    this.#age = 0;
    this.#glass = this.openWindow(46, { z: 600, ...STILL });
    this.#glass.lit = PLAIN;
    this.#look = new Look({
      ...options,
      answer: (value) => {
        this.close();
        answer(value);
      },
    });
    // Only for the way back: what can be examined is not given away.
    this.choose({
      items: [],
      about: 'Examine the picture',
      cancel: () => {
        this.#look.leave();
        return false;
      },
    });
    this.desk.tell('Examine the picture. The arrow keys move the loupe, Enter looks closer.');
    this.#follow();
  }

  get caption() {
    return this.#look.found ? 'There is something here' : super.caption;
  }

  update() {
    super.update();
    if (!this.isOpen) return;
    if (this.ready) this.#age += 1;
    let [x, y] = [0, 0];
    for (const key of this.#held) {
      x += WAYS[key][0] * LOOK_SPEED;
      y += WAYS[key][1] * LOOK_SPEED;
    }
    this.#look.move(x, y); // also without a key: the picture may have come only now
    this.#follow();
    // No pointer over the glass, and a finger doesn't move the page. But a menu may have opened over it.
    byId('screen').classList.toggle('looking', this.active);
  }

  #follow() {
    const lit = this.#look.found ? MARKED : PLAIN;
    if (lit !== this.#glass.lit) this.desk.tell(this.#look.found ? 'There is something here' : '');
    this.#glass.lit = lit;
    this.#glass.shift = this.#look;
    this.#glass.hidden = this.choice.hint !== null; // the pointer is on the plate for the way back
  }

  press(key) {
    if (key in WAYS) this.#held.add(key);
    else if (key === 'confirm') this.#examine();
    return super.press(key); // an arrow key also takes the focus back from the buttons
  }

  release(key) {
    this.#held.delete(key);
    super.release(key);
  }

  point(x, y) {
    this.#look.pointAt(x, y);
  }

  click(x, y) {
    this.#look.pointAt(x, y); // a tap moves no pointer first
    this.#examine();
  }

  #examine() {
    if (this.#age >= GUARD) this.#look.examine(); // a press for the line before doesn't
  }

  close(how) {
    if (this.isOpen) byId('screen').classList.remove('looking');
    super.close(how);
  }
}
