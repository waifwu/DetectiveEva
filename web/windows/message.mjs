// What stands in the picture while the story runs: the message with its name plates, the marks of Auto and Skip,
// the name of the place, the subtitle, and the radio picture of a cutscene.

import { wrapEvenly } from '../../engine/letters.mjs';
import { isTranslated, t } from '../../engine/translation.mjs';
import { Window } from '../../engine/windows.mjs';
import { RADIO, Radio } from './radio.mjs';
import { Screen } from './screen.mjs';

const MESSAGE = 10;
const NAME = 11;
const PLACE = 38;
const MARK = 45;

const TEXT = 300; // the text area that they have
const MARKER = 101; // "next", at the lower right of the message
const BLINK = 2;
/**
 * Pixels in a whole scroll: 4 in each of its 7 steps. A line is 25 high, so the last step is a short one (0x2ce790). In
 * English it is 32, and the last step as long as the others.
 */
const SCROLL = 28;

/** The window has a plate on either side, and `other` is the one that is hidden. */
const PLATES = { L: { text: 301, other: 100 }, R: { text: 300, other: 101 } };
/** The same for the marks: the node of the other one, by mode. */
const MARKS = { auto: 101, skip: 100 };
const SUBTITLE = { size: 26, x: 320, y: 413, align: 'center' }; // `y` is the middle of the line
/** English ones may take two lines. `rise`: how much higher the first one stands then. */
const LONG_SUBTITLE = { room: 600, line: 29, rise: 11 };

/**
 * Open from the start of a story to its end. It follows `game.story` by itself and never takes input: keys and clicks
 * go on to the story. Only its marker is a button, too, for those who can't click the picture.
 */
export class MessageScreen extends Screen {
  static windows = [RADIO, MESSAGE, NAME, PLACE, MARK];

  #message;
  #plates; // two of them take turns, so that one goes while the other comes. The first is the one in use
  #named; // who is on it, and on which side
  #blinks; // the marker has been there since the window opened
  #marks; // by mode
  #place;
  #subtitle;
  #radio;
  #spots;
  #hasSpot;

  constructor({ game }) {
    super();
    this.game = game;
  }

  get wantsInput() {
    return false;
  }

  open() {
    const make = (n, z, hiddenNode) => {
      const window = new Window(n, this.desk.assets, { z });
      if (hiddenNode) window.hiddenNodes.add(hiddenNode);
      return window;
    };
    this.#message = make(MESSAGE, 700, MARKER);
    this.#plates = [make(NAME, 700), make(NAME, 700)];
    this.#marks = new Map(Object.entries(MARKS).map(([mode, other]) => [mode, make(MARK, 700, other)]));
    this.#place = make(PLACE, 600);
    this.windows = [this.#message, ...this.#plates, ...this.#marks.values(), this.#place];
    this.#radio = new Radio(this);
    this.#subtitle = this.openWindow(null, { z: 601 });
    this.#subtitle.addArea(TEXT, SUBTITLE);
    this.#spots = this.desk.openSpots({ onpick: () => this.game.press() });
    this.#named = '';
    this.#blinks = false;
    this.#hasSpot = false;
  }

  close(options) {
    this.#spots.hide();
    super.close(options);
  }

  update() {
    const { over, window, mode, stage, talk, battle } = this.game.story;
    if (over) {
      for (const one of this.windows) one.close();
    } else {
      // Skip is so fast that a window would never get to its place.
      for (const one of this.windows) one.instant = this.desk.calm || mode === 'skip';
      this.#showMessage(window, mode);
      this.#showMarks(mode);
      this.#showPlace(stage.place);
      this.#showSubtitle(stage.subtitle);
      this.#radio.show(battle ? null : talk); // a fight has a screen of its own for it
    }
    this.#showSpot();
  }

  /** Opens a window again that has closed, or that is still closing. */
  #open(window, { hides = false } = {}) {
    this.desk.add(window.open(), { hides });
    if (window.instant) window.update(); // or there would be a gap between two plates
  }

  // The message

  #showMessage({ open, speaker, side, lines, scroll, waiting }, mode) {
    const window = this.#message;
    if (!open) window.close();
    else if (!window.isOpen) {
      this.#open(window, { hides: true });
      this.#blinks = false;
    }
    this.#showName(open ? speaker : '', side);
    this.#showMarker(waiting && window.settled && mode === 'normal');
    if (!open) return;
    // The line of a save is there at once, but would hang out of the window as long as it grows. When the text moves up,
    // its top line goes first (0x2ce680).
    window.setText(TEXT, window.settled ? lines.slice(scroll ? 1 : 0) : []);
    const area = window.areas.get(TEXT);
    const top = area.line > area.size ? (area.size - area.line) / 2 : 0; // see LATIN_LINES
    area.y = top + (scroll ? Math.max(0, area.line - scroll * SCROLL) : 0);
  }

  /** It starts dark after an opening. From then on its clip never stops, so the next one may start bright (0x2ce470). */
  #showMarker(isShown) {
    const window = this.#message;
    if (!isShown) window.hiddenNodes.add(MARKER);
    else if (window.hiddenNodes.delete(MARKER) && !this.#blinks) {
      window.play(BLINK, { loop: true, replace: true }).update();
      this.#blinks = true;
    }
  }

  /** The plate stays as long as the same one speaks on the same side (0x2ceec0). */
  #showName(speaker, side) {
    const named = speaker && side + speaker;
    if (named === this.#named) return;
    this.#named = named;
    const [last, next] = this.#plates;
    last.close();
    if (!speaker) return;
    const { text, other } = PLATES[side];
    next.hiddenNodes = new Set([other]);
    next.setText(text, speaker);
    this.#open(next, { hides: true });
    this.#plates = [next, last];
  }

  /** They belong to the message and are only seen with it (0x2ce2e0). */
  #showMarks(current) {
    for (const [mode, window] of this.#marks) {
      if (mode !== current) window.close();
      else if (!window.isOpen) this.#open(window, { hides: true });
      window.hidden = this.desk.hidden || !this.#message.isOpen;
    }
  }

  // The rest

  #showPlace({ text, visible }) {
    const window = this.#place;
    if (!visible) {
      window.close();
      return;
    }
    if (!window.isOpen) this.#open(window);
    this.#say(window, text);
  }

  #showSubtitle(text) {
    const lines = isTranslated() && text ? wrapEvenly(t(text), LONG_SUBTITLE.room, SUBTITLE.size) : text;
    this.#say(this.#subtitle, text, lines);
    const isLong = Array.isArray(lines) && lines.length > 1;
    Object.assign(this.#subtitle.areas.get(TEXT), { line: LONG_SUBTITLE.line, y: SUBTITLE.y - (isLong ? LONG_SUBTITLE.rise : 0) });
  }

  /** Writes it, and has a screen reader say it if it is new. */
  #say(window, text, lines = text) {
    const before = window.areas.get(TEXT)?.lines;
    window.setText(TEXT, lines);
    if (text && window.areas.get(TEXT).lines !== before) this.desk.tell(text);
  }

  // The button

  /** It stays while the letters come, and so does the focus on it from line to line. */
  #showSpot() {
    const { desk, game: { story } } = this;
    const hasSpot = this.#message.settled && !desk.hidden && !desk.active && !story.request && !story.notice;
    if (hasSpot === this.#hasSpot) return;
    this.#hasSpot = hasSpot;
    if (hasSpot) this.#spots.show([{ id: 'next', label: '次へ', gloss: 'Next line', box: this.#message.restBox(MARKER) }]);
    else this.#spots.hide();
  }
}
