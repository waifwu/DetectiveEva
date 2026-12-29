// Fight 13: window 047 with a stick that has to be shaken, twice (0x342e50), and window 052 with the button that has to be
// pressed (0x346870). The mind of the player drives them through their entries in `fight.hud`:
//
// - 'AnalogStick' (right) and 'AnalogStick2' (left): `isShown`, and `time` of the stick's picture. It adds 3 in each step
//   and starts at 24 or at 0, so that the two lean to opposite sides (0x33c6f0)
// - 'Continuation': `button`, null or a name as in the pad: 'square', 'l1' ... `isComing`: one will be shown soon

import { language } from '../../../engine/translation.mjs';
import { PLATE } from '../plate.mjs';
import { pressGloss, smallGloss } from './glosses.mjs';
import { HudScreen } from './hud-screen.mjs';
import { openKey, writeKey } from './key-plate.mjs';
import { buttonName, hasOriginalButtons } from './names.mjs';

const CLIP = 2; // the only one that is used
const STICKS = { AnalogStick: { x: 30, y: -40, z: 400 }, AnalogStick2: { x: 140, y: -40, z: 400 } };
const STICK = 100;
const TURN = 51; // its picture is where it began after 48, and 3 come at a time

/** What takes the place of a stick, where the player hasn't one, and the middle of its picture. */
const KEYS = {
  AnalogStick: { x: 370, words: { keys: 'IJKL', touch: { en: 'Buttons', es: 'Botones' } } },
  AnalogStick2: { x: 260, words: { keys: 'WASD' } },
};
const KEY = { y: 266, height: 40, size: 22, z: 390 };
/** How far it leans to each side, as the stick does (hud.md 8.1): at the left, upright, at the right, upright. */
const LEANS = [-6, 0, 6, 0];
const LEAN = 12;

export class StickScreen extends HudScreen {
  static windows = [47, PLATE];

  #window;
  #key;

  open() {
    this.#window = this.openWindow(47, { ...STICKS[this.part.kind], enter: CLIP, idle: CLIP });
    this.#window.hidden = true;
    this.#key = openKey(this, { ...KEY, x: KEYS[this.part.kind].x, text: null });
    this.#key.hidden = true;
  }

  get gloss() {
    return this.part.isShown ? smallGloss('shake', this.device()) : null;
  }

  step() {
    const { part } = this;
    const { x, words } = KEYS[part.kind];
    const word = words[this.device()] ?? null;
    const text = word?.en ? word[language()] ?? word.en : word;
    const time = (part.time ?? 0) % TURN;
    this.#window.hidden = !part.isShown;
    this.#window.change(STICK, { time });
    this.#window.hiddenNodes = new Set(text ? [STICK] : []);
    this.#key.hidden = !part.isShown || !text;
    if (text) writeKey(this.#key, { ...KEY, text, x: x + LEANS[Math.floor(time / LEAN) % LEANS.length] });
  }
}

const BUTTON_PLACE = { x: 300, y: 220, z: 500 };
const BUTTONS = { circle: 101, triangle: 102, square: 103, cross: 104, l1: 105, l2: 106, r1: 107, r2: 108 };
/** Our key, in the place of the picture of the button. */
const BIG_KEY = { x: 519, y: 128, height: 50, size: 30, z: 490 };

export class ButtonScreen extends HudScreen {
  static windows = [52, PLATE];

  #window;
  #key;

  open() {
    this.#window = this.openWindow(52, { ...BUTTON_PLACE, enter: CLIP, idle: null });
    this.#window.hidden = true;
    this.#key = openKey(this, { ...BIG_KEY, text: null });
    this.#key.hidden = true;
  }

  get gloss() {
    if (this.part.button) return pressGloss(this.part.button, this.device());
    return this.part.isComing ? smallGloss('stamp', this.device()) : null;
  }

  step() {
    const { button } = this.part;
    const device = this.device();
    const isPicture = hasOriginalButtons(device);
    this.#window.hidden = !button;
    this.#window.hiddenNodes = new Set(Object.values(BUTTONS).filter((node) => !isPicture || node !== BUTTONS[button]));
    this.#key.hidden = !button || isPicture;
    if (button) writeKey(this.#key, { ...BIG_KEY, text: buttonName(button, device) });
  }
}
