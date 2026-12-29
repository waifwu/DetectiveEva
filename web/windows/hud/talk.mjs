// What is said in a fight: window 008, and the big text in the middle of the picture, for which the fight stands still.
//
// Reads `fight.talk` (engine/battle/talk.mjs): what radio.mjs says, and `centre`, null or `{ lines, alpha, dark, y }` of
// the big text (0x345c30): how solid it is, how dark the picture behind it, 0 to 1, and how far above the middle of the
// picture the text begins, in pixels.

import { textWidth } from '../../../engine/letters.mjs';
import { isTranslated } from '../../../engine/translation.mjs';
import { Radio } from '../radio.mjs';
import { glossOf, hintOf } from './glosses.mjs';
import { HudScreen } from './hud-screen.mjs';
import { wordingOf } from './wordings.mjs';

const LETTER = 20; // cmn[0x10c], the size of the letters and the height of a line
const LATIN_LINE = 25; // the letters of the English reach below it
const BLACK = [0, 0, 0];
const WORDS = 1;
const SHADOW = 2;
const Z = { plate: -100, shadow: -190, words: -200 };
const PLATE = { image: null, x: 320, y: 240, width: 640, height: 480, z: Z.plate };

/** A line in other words comes up as fast as the one that it stands for: as much of it is there. */
function sayOtherwise({ text, letters }, words) {
  return { text: words, letters: Array.from(words, (_, i) => letters[Math.floor((i * text.length) / words.length)]) };
}

export class TalkScreen extends HudScreen {
  static windows = [8];

  #radio;
  #layer;
  #told = '';

  open() {
    this.#layer = this.openWindow(null);
    const line = isTranslated() ? LATIN_LINE : LETTER;
    this.#layer.addArea(SHADOW, { size: LETTER, line, color: BLACK, z: Z.shadow });
    this.#layer.addArea(WORDS, { size: LETTER, line, z: Z.words });
    this.#radio = new Radio(this);
    if (this.fight.paused) this.step(); // it is opened anew in the pause, and has to say again what it said
  }

  get hasWords() {
    return true;
  }

  /** The big text goes on while everything else rests. */
  get rests() {
    return this.fight.paused;
  }

  get gloss() {
    const { centre, shown, source } = this.fight.talk ?? {};
    if (centre && this.fight.frozen) return glossOf(centre.source, this.fight.id, this.device());
    return shown ? hintOf(source, this.device()) : null;
  }

  step() {
    const { talk } = this.fight;
    this.#radio.window.instant = this.desk.calm;
    const line = talk?.text ? wordingOf(talk.source, this.device()) : null;
    this.#radio.show(talk, line ? sayOtherwise(talk, line) : {});
    this.#showCentre(talk?.centre ?? null);
    this.#tell(talk, line);
  }

  /** The block stands in the middle, its lines begin below each other. */
  #showCentre(centre) {
    const { areas } = this.#layer;
    const { alpha = 0, dark = 0, y = 0 } = centre ?? {};
    const lines = (centre && wordingOf(centre.source.join('/'), this.device())?.split('/')) ?? centre?.lines ?? [];
    const x = 320 - Math.max(0, ...lines.map((line) => textWidth(line, LETTER))) / 2;
    const higher = (Math.max(0, lines.length - 1) * (areas.get(WORDS).line - LETTER)) / 2;
    for (const [id, aside] of [[WORDS, 0], [SHADOW, 2]]) {
      this.#layer.setText(id, lines);
      Object.assign(areas.get(id), { x: x + aside, y: 240 - y - higher + aside, alpha });
    }
    this.#layer.pictures = dark > 0 ? [{ ...PLATE, alpha: dark }] : [];
  }

  /** For screen readers: every new line once. A big text says what to press, so they get the English with our keys. */
  #tell(talk, line) {
    const text = talk?.centre?.lines.join('\n') ?? line ?? talk?.text ?? '';
    if (text && text !== this.#told) this.desk.tell(talk.centre ? glossOf(talk.centre.source, this.fight.id, this.device()) : text);
    this.#told = text;
  }
}
