// The player's points: window 001 with a face and the bar, 009 with the sync rate of Unit 01, and the red eye 048 on it.
//
// Reads of `fight.arena.player`: `n`, `hp`, `hpMax`, `syncShown()`. Of `fight.talk`: `shown`, `portrait`.

import { HealthBar, SyncBlade, syncDigits } from './numbers.mjs';
import { HudScreen } from './hud-screen.mjs';

const PLACE = { x: 310, y: -110, z: 500 };
const CLIP = { opening: 1, idle: 2, hit: 4 };

const FACE = 104;
const FACES = { pilot: 0, unit01: 10, student: 20 }; // times of its picture
const UNIT01 = 101;
const STUDENT = 1;

const GREEN = 110;
const RED = [111, 112, 113, 114];

const BLADE = 102;
const DIGITS = [120, 121, 122, 123, 124];
const DIGIT = 0.063; // from one digit to the next in the texture (0x350e90)
const EYE_PLACE = [485, -5, -10]; // on the blade (0x3432b0)

const isIdle = ({ clip }) => clip.slot === CLIP.idle || clip.slot === null;

export class GaugeScreen extends HudScreen {
  static windows = [1, 9, 48];

  #health = new HealthBar();
  #blade = new SyncBlade();
  #gauge;
  #sync = null;
  #eye = null;

  open() {
    this.#gauge = this.openWindow(1, PLACE);
    this.#showBar();
  }

  step() {
    const { player } = this.fight.arena;
    if (!player) return;
    if (player.n === UNIT01 && !this.#sync) this.#sync = this.openWindow(9, PLACE);
    this.#gauge.change(FACE, { time: this.#faceOf(player) });
    if (this.#health.step(player.hp / player.hpMax)) this.#flash();
    this.#showBar();
    if (this.#sync) this.#showSync(player.syncShown());
  }

  /** The pilot himself, while a line is on the band that has no portrait: it is his own (0x346070). */
  #faceOf({ n }) {
    const { talk } = this.fight;
    if (n === STUDENT) return FACES.student;
    return n === UNIT01 && !(talk?.shown && talk.portrait === 0) ? FACES.unit01 : FACES.pilot;
  }

  #flash() {
    const both = [this.#gauge, this.#sync].filter(Boolean);
    if (both.every(isIdle)) {
      for (const window of both) window.play(CLIP.hit, { replace: true }).play(CLIP.idle, { loop: true });
    }
    if (this.part?.bacillus && this.#sync) this.#blink();
  }

  /** It glows up, swells and fades, once for each hit. */
  #blink() {
    const [first, ...others] = [1, 2, 3];
    if (!this.#eye) this.#eye = this.openWindow(48, { enter: first, idle: null }).hangOn(this.#sync, BLADE, EYE_PLACE);
    else this.#eye.play(first);
    for (const slot of others) this.#eye.play(slot);
  }

  #showBar() {
    const { green, pieces } = this.#health;
    this.#gauge.change(GREEN, { cut: [0, green] });
    pieces.forEach(({ from, to, alpha }, i) => this.#gauge.change(RED[i], { cut: [from, to], color: [1, 1, 1, alpha] }));
  }

  #showSync(value) {
    const window = this.#sync;
    syncDigits(value).forEach((digit, i) => window.change(DIGITS[i], { cell: digit * DIGIT }));
    const turn = this.#blade.step(value, window.clip.slot !== CLIP.opening);
    window.moveNode(BLADE, turn === null ? null : { turn });
  }
}
