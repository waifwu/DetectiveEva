// The Talk window of a fight (window 008, 0x344570): the picture and the line of whoever is on the radio, and
// the big text in the centre, for which the whole fight stands still. The page draws it as it draws the one of
// a cutscene: `x y portrait portraitShown bandShown text clips` mean the same in both.

import { isLatin, letterWidth } from '../letters.mjs';
import { t, textAt } from '../translation.mjs';
import { cut } from './clock.mjs';

// Two clips one after the other. The original adds up seconds and cuts them off: 50 and 20 frames are just short of 70,
// which is one step less, and 50 and 35 are 85.
const seconds = (frames) => Math.fround(frames * Math.fround(1 / 60));
const both = (one, other) => cut(cut(seconds(one) + seconds(other)) * 60);

/** Which clips of the window come and go (0x345950). */
const CLIP = { bandIn: 1, bandOut: 3, unfold: 4, fold: 5 };
const OPENING = both(50, 35); // 0x3448f0
const CLOSING = both(50, 20);
const NO_PICTURE = -1;
const BLANK = '　';
const SECOND = cut(1 / 60);
const LAST_LESSON = 2; // after the first three texts of the tutorial the centre text no longer stays

// Bytes in cmnparam.
const LETTER_DELAY = 0xf0;
const LETTER_FADE = 0xf4;
const DARKNESS = 0xf8;
const DARKEN = 0xfc;
const READING_TIME = 0x100;
const FALL = 0x104;
const FLOOR = 0x108;
const LINE_HEIGHT = 0x10c;
const CENTRE_TIME = 0x230; // in seconds

/** In the language of the page. What the program says by itself has no `place` in a script. */
const wordsFor = (japanese, place) => textAt(place, null) ?? t(japanese);

const up = (value, step, most) => (value < most ? cut(value + step) : most);
const down = (value, step) => (value > 0 ? cut(value - step) : 0);

export class FightTalk {
  #fight;
  #person = -2; // what was asked for last. A picture is asked for anew every time
  #timer = 0;
  #reading = -1; // frames left to read a line that is out
  #second = false;
  #place = null; // of the line, if a script says it
  #cmn;

  x = 320;
  y = 240;
  portrait = 0; // 1 Misato, 2 Gendo, 3 Rei, 4 Asuka, 5 the bridge
  portraitShown = false;
  bandShown = false;
  /** The line, and how strong each letter of it is so far, 0 to 1. The others aren't there yet. */
  text = '';
  letters = [];
  /** The line as the script has it. */
  source = '';
  /** Every clip asked for so far, for the page to play in turn. `replace` cuts the ones before it short. */
  clips = [];
  /** 'rest', 'opening', 'typing', 'closing', 'centre' or 'parked' (the centre text stays, higher up). */
  state = 'rest';
  shown = false;
  /**
   * `{ text, lines, source, place, dark, alpha, y }`: the big text, its lines as the script has them, and the place there,
   * how dark the picture is behind it, and how far above the middle it begins, or null.
   */
  centre = null;
  /** A script has put somebody on the radio: until the window closes no fighter says anything. */
  scriptHolds = false;
  /** How long the next `talk wait` stays when all is out, or -1 for the usual time. */
  voiceWait = -1;
  /** The fight is over, and the window goes for good. */
  closing = false;

  constructor(fight) {
    this.#fight = fight;
    this.#cmn = (offset) => fight.arena.cmn(offset);
  }

  /** `second`: only the picture, without the band (0x345950). */
  show(second = false, noPicture = false) {
    if (this.shown) return;
    this.#second = second;
    this.shown = true;
    this.bandShown = !second;
    this.portraitShown = !(noPicture || this.#person === NO_PICTURE);
    if (!second) this.clips.push({ slot: CLIP.bandIn, replace: true });
    if (this.portraitShown) this.clips.push({ slot: CLIP.unfold, replace: false });
    this.#go('opening', OPENING);
  }

  hide() {
    if (!this.shown) return;
    if (this.portraitShown) this.clips.push({ slot: CLIP.fold, replace: true });
    if (!this.#second) this.clips.push({ slot: CLIP.bandOut, replace: false });
    this.shown = false;
    this.portraitShown = false;
    this.bandShown = false;
    this.#go('closing', CLOSING);
  }

  #go(state, time) {
    this.state = state;
    this.#timer = time;
  }

  /** Who is on the radio: 1 and up have a picture, 0 is Shinji, -1 nobody (0x345530). */
  call(person, { byScript = false } = {}) {
    if (byScript) this.scriptHolds = true;
    if (person === this.#person) return;
    this.#person = person;
    if (person >= 1) {
      this.portrait = person;
      this.#person = -2;
      return;
    }
    this.portrait = 0;
    if (person !== NO_PICTURE || !this.shown) return;
    this.hide();
    this.show();
  }

  /** Types a line, once the band is open. `text` is in Japanese, and `place` where a script says it. */
  say(text, place = null) {
    this.source = text;
    this.#place = place;
    this.text = wordsFor(text, place);
    this.letters = [];
    this.state = 'typing';
  }

  /** The big text. The fight stands still from when the band is gone until this has been read (0x345c30). */
  tell(text, place = null) {
    const lines = wordsFor(text, place).split('/');
    this.text = '';
    this.letters = [];
    const y = (lines.length * this.#cmn(LINE_HEIGHT)) / 2;
    const { tutorial } = this.#fight;
    this.centre = {
      text: lines.join('\n'), lines, source: text.split('/'), place, dark: 0, alpha: 0, y,
      time: this.#cmn(CENTRE_TIME), leaves: false, isNew: true,
      stays: Boolean(tutorial) && !tutorial.allows(LAST_LESSON),
    };
    this.#go('closing', CLOSING);
  }

  /** The page is in the other language now. As much of the line is there as before, and the big text stays where it is. */
  changeLanguage() {
    if (this.text) {
      const [before, letters] = [this.text.length, this.letters];
      this.text = wordsFor(this.source, this.#place);
      this.letters = Array.from(this.text, (_, i) => letters[Math.floor((i * before) / this.text.length)])
        .filter((alpha) => alpha !== undefined);
    }
    if (!this.centre) return;
    const lines = wordsFor(this.centre.source.join('/'), this.centre.place).split('/');
    Object.assign(this.centre, { lines, text: lines.join('\n') });
  }

  /** `<talk clear>`: a centre text that has stayed fades out (0x346040). */
  clear() {
    if (this.centre?.leaves) return;
    if (this.centre) Object.assign(this.centre, { leaves: true, stays: false });
    this.state = 'centre';
  }

  /** What `<talk wait>` waits for. The time to read a line runs only while somebody asks (0x345a90). */
  read(dt) {
    if (this.closing || this.state === 'rest' || this.state === 'parked') return true;
    if (this.state === 'centre') return this.centre === null;
    if (this.state !== 'typing' || this.letters.length < this.text.length || this.letters.some((alpha) => alpha < 1)) return false;
    if (this.#reading === -1) {
      this.#reading = this.voiceWait > -1 ? this.voiceWait : this.#cmn(READING_TIME);
      this.voiceWait = -1;
      return false;
    }
    this.#reading -= dt;
    if (this.#reading >= 0) return false;
    this.#reading = -1;
    return true;
  }

  /** Comes last in a step, and is all that goes on while the fight stands still (0x344a80). */
  update(dt) {
    if (this.closing) return;
    if (this.state === 'closing' || this.state === 'opening') {
      this.#timer = cut(this.#timer - dt);
      if (this.#timer < 0) this.#turnedOver();
    } else if (this.state === 'typing') {
      if (this.shown) this.#type(dt);
    } else if (this.centre && this.state === 'parked') {
      this.centre.y = Math.min(cut(this.centre.y + this.#cmn(FALL) * dt), this.#cmn(FLOOR));
      this.centre.leaves = false;
    } else if (this.state === 'centre') this.#tellOn(dt);
  }

  #turnedOver() {
    if (this.state === 'opening') {
      this.state = 'typing';
      return;
    }
    this.text = '';
    this.letters = [];
    this.scriptHolds = false;
    if (this.centre) this.#go('centre', 1);
    else this.state = 'rest';
  }

  /** A letter every six frames, and a blank takes one (0x345320). A Latin one takes less, for it is narrower. */
  #type(dt) {
    if (this.#timer < 0 && this.letters.length < this.text.length) {
      const letter = this.text[this.letters.length];
      const isBlank = letter === BLANK || (isLatin(letter) && letter === ' ');
      this.letters.push(isBlank ? 1 : 0);
      if (!isBlank) this.#timer = this.#cmn(LETTER_DELAY) * (isLatin(letter) ? letterWidth(letter, 1) : 1);
    }
    this.#timer = cut(this.#timer - dt);
    const step = this.#cmn(LETTER_FADE);
    this.letters = this.letters.map((alpha) => up(alpha, step, 1));
  }

  #tellOn(dt) {
    if (this.#timer > 0) {
      this.#timer -= dt;
      if (this.#timer <= 0 && this.centre) this.#fight.frozen = true;
      return;
    }
    const { centre } = this;
    if (!centre) return;
    const [fade, dark, darken] = [LETTER_FADE, DARKNESS, DARKEN].map(this.#cmn);
    if (!centre.leaves) {
      centre.dark = up(centre.dark, darken, dark);
      if (centre.dark >= dark) centre.alpha = up(centre.alpha, fade, 1);
      centre.time = cut(centre.time - SECOND);
      if (centre.time < 0) centre.leaves = true;
    } else {
      if (!centre.stays) centre.alpha = down(centre.alpha, fade);
      centre.dark = down(centre.dark, darken);
      if ((centre.stays ? centre.dark : centre.alpha) === 0) this.#told();
    }
    if (this.centre && this.#fight.arena.pad.held('circle')) centre.leaves = true;
  }

  /** It has been read. In the tutorial it moves up and stays, and the next thing is allowed (0x3457e0, 0x345870). */
  #told() {
    const { centre } = this;
    if (centre.stays) {
      this.state = 'parked';
      Object.assign(centre, { dark: 0, alpha: 1 });
    } else this.centre = null;
    this.#fight.frozen = false;
    if (centre.isNew) this.#fight.tutorial?.nextStep();
    centre.isNew = false;
  }
}
