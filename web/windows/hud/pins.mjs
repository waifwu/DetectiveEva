// The bowling of fights 10, 21 and 11: how far the pins have come, window 006 (0x346410), and what the button does while
// the hammer is held or thrown, window 053 (0x3465f0).
//
// Reads of `fight.bowling`, the manager of the bowling: `way` of `limit`, and `isAiming`, true from the start of the
// throwing stance (0x3101b0) to its end. And of `fight.arena.player`: `held`.

import { language } from '../../../engine/translation.mjs';
import { PLATE } from '../plate.mjs';
import { smallGloss } from './glosses.mjs';
import { HudScreen } from './hud-screen.mjs';
import { extraWidth, openKey } from './key-plate.mjs';
import { hasOriginalButtons, nameOf } from './names.mjs';
import { pinPlace } from './numbers.mjs';

const PLACE = { x: 315, y: 235, z: 500 };
const PIN = 500;
const CLIP = { idle: 2, late: 4 };

const HAMMER = 302;
const HELP_PLACE = { x: 320, y: 240, z: 500 };
/** What 053 says, with its clips, and where its picture of the button is. */
const HELPS = {
  carry: { clips: { enter: 1, idle: 2, leave: 3 }, texts: ['で投球フォーム'], x: 403 },
  bowl: { clips: { enter: 4, idle: 5, leave: 6 }, texts: ['で投球', '左右で方向調整'], x: 498 },
};
const FIRST_TEXT = 300;
const BUTTON = 100;
const KEY = { y: 28, height: 26, size: 16, z: 490 };
/** The original's "with left and right", where left and right are keys. */
const AIM = { keys: { en: 'A / D to aim', es: 'A / D para apuntar', ja: 'Ａ／Ｄで方向調整' } };

export class PinsScreen extends HudScreen {
  static windows = [6, 53, PLATE];

  #scale;
  #isLate;
  #help; // `{ kind, window }`, or null

  open() {
    this.#isLate = false;
    this.#help = null;
    this.#scale = this.openWindow(6, { ...PLACE, enter: CLIP.idle, idle: CLIP.idle }); // its opening is never seen
  }

  get hasWords() {
    return true;
  }

  get gloss() {
    return this.#help ? smallGloss(this.#help.kind, this.device()) : null;
  }

  step() {
    const { bowling, arena } = this.fight;
    if (!bowling) return;
    const { x, isLate } = pinPlace(bowling.way, bowling.limit);
    this.#scale.moveNode(PIN, { place: [x, 10, 0] });
    if (isLate && !this.#isLate) this.#scale.play(CLIP.late, { loop: true, replace: true });
    this.#isLate ||= isLate;
    this.#showHelp(bowling.isAiming ? 'bowl' : arena.player?.held?.n === HAMMER ? 'carry' : null);
  }

  #showHelp(kind) {
    if (kind === (this.#help?.kind ?? null)) return;
    if (this.#help) {
      const { kind: old, window, key } = this.#help;
      window.close(HELPS[old].clips);
      key?.close();
      this.windows = this.windows.filter((one) => one !== window && one !== key);
    }
    this.#help = kind && this.#openHelp(kind);
  }

  #openHelp(kind) {
    const { clips, texts, x } = HELPS[kind];
    const device = this.device();
    const window = this.openWindow(53, { ...HELP_PLACE, ...clips });
    texts.forEach((text, i) => window.setText(FIRST_TEXT + i, text));
    const aim = kind === 'bowl' && AIM[device];
    if (aim) window.setText(FIRST_TEXT + 1, aim[language()]);
    if (hasOriginalButtons(device)) return { kind, window };
    window.blankNodes.add(BUTTON); // the texts hang on it
    const look = { ...KEY, text: nameOf('punch', device) };
    const extra = extraWidth(look); // it grows to the left, where the second text makes way
    if (texts.length > 1) window.areas.get(FIRST_TEXT + 1).x = -extra;
    return { kind, window, key: openKey(this, { ...look, x: x - extra / 2 }) };
  }
}
