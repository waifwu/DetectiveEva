// What was cut, in EXTRA: the original has no such page. It takes the third tab of the files (023) and the list and the
// arrows of the music (035, 050). Each page has one or two parts, and below the list stands what the chosen piece is.

import { TITLE_MUSIC } from '../../engine/title.mjs';
import { CHOSEN } from '../../engine/windows.mjs';
import { CUT_PAGES, recordingsOf } from '../cut-content.mjs';
import { Enlarged } from '../enlarged.mjs';
import { BookPage } from './book.mjs';
import { DetailScreen } from './evidence.mjs';
import { PictureScreen } from './picture.mjs';

const NOWHERE = -1; // the cursor is on the tabs
const LIST = { window: 35, z: 100, columns: 2, firstBar: 101, bars: 14, firstName: 300, number: 314 };
const HEADS = [60, 338];
const HEAD = { y: 70, size: 18, room: 250 };
const ABOUT = { x: 62, y: 306, size: 18, line: 29, room: 516 };
const IN_FRONT = -110; // of the arrows, too
const HEARD = { ...ABOUT, y: ABOUT.y + 2 * ABOUT.line, color: CHOSEN };

/** Line by line, as the bars of the window count: two parts stand side by side, so there can be gaps. */
function slotsOf(parts) {
  if (parts.length === 1) return parts[0].entries;
  const rows = Math.max(...parts.map(({ entries }) => entries.length));
  return Array.from({ length: rows }, (_, row) => parts.map(({ entries }) => entries[row] ?? null)).flat();
}

/**
 * `game.playCut` plays a scene or a fight, and leads back here. `game.playVoice` plays a recording. `at`: the `id` of the
 * piece that the cursor starts on.
 */
export class CutPage extends BookPage {
  static windows = [23, LIST.window, 33, 50, ...DetailScreen.windows];
  static tab = { window: 23, label: '没コンテンツ', gloss: 'Cut Content', isOurs: true };

  #game;
  #window;
  #words;
  #start;
  #heard = new Map(); // by the `id` of a piece, how many of its recordings have been played
  #isSpeaking = false;

  constructor({ game, at }) {
    super(CUT_PAGES);
    this.#game = game;
    this.#start = at;
  }

  open() {
    this.#window = this.openWindow(LIST.window, { z: LIST.z, words: [] }); // not which keys play and stop
    this.#words = this.openWindow(null, { z: LIST.z - 10 });
    HEADS.forEach((x, i) => this.#words.addArea(`head ${i}`, { ...HEAD, x, color: CHOSEN }));
    this.#words.addArea('about', ABOUT);
    this.#words.addArea('heard', HEARD);
    const page = CUT_PAGES.findIndex((parts) => parts.some(({ entries }) => entries.some(({ id }) => id === this.#start)));
    super.open(Math.max(0, page));
    this.choose({
      name: 'Cut content',
      columns: LIST.columns,
      index: Math.max(0, this.#pieces.findIndex(({ id }) => id === this.#start)),
      items: this.#items,
      light: (index) => this.#light(index),
      turn: (step) => this.turn(step),
      pick: (index) => this.#pick(this.#pieces[index]),
      cancel: () => (this.#isSpeaking ? this.#beQuiet() : this.back()),
    });
    this.#show();
  }

  /** All on this page that can be chosen. */
  get #pieces() {
    return slotsOf(this.list).filter(Boolean);
  }

  get #items() {
    const slots = slotsOf(this.list);
    return slots.flatMap((entry, i) => (entry
      ? { label: entry.label, gloss: entry.gloss, slot: i, box: () => this.#window.restBox(LIST.firstBar + i) } : []));
  }

  fill() {
    this.#beQuiet();
    this.#start = null;
    this.choice.change({ items: this.#items, index: 0 });
    this.#show();
  }

  #show() {
    const slots = slotsOf(this.list);
    for (let i = 0; i < LIST.bars; i += 1) {
      const node = LIST.firstBar + i;
      if (slots[i]) this.#window.hiddenNodes.delete(node);
      else this.#window.hiddenNodes.add(node);
      this.#window.setText(LIST.firstName + i, slots[i]?.label ?? null);
    }
    this.#window.setText(LIST.number, this.number);
    HEADS.forEach((_, i) => this.#words.setText(`head ${i}`, this.list[i]?.head ?? null));
  }

  #light(index) {
    const entry = this.#pieces[index];
    if (entry) this.#start = entry.id;
    this.#window.lit = new Set(entry ? [LIST.firstBar + slotsOf(this.list).indexOf(entry)] : []);
    this.#words.setText('about', index === NOWHERE ? null : entry.about);
    this.#tellHeard(entry);
  }

  #pick(entry) {
    const { pictures, item, codes, gloss } = entry;
    if (pictures) this.desk.open(new PictureScreen(new Enlarged({ ...entry, name: gloss }, this.#game.pictures.get)));
    else if (item) this.desk.open(new DetailScreen({ game: this.#game, request: { item }, answer: () => {}, z: IN_FRONT }));
    else if (codes !== undefined) this.#playNext(entry);
    else this.#game.playCut(entry);
  }

  // Recordings

  #playNext(entry) {
    const names = recordingsOf(entry, this.#game.extras.unheard);
    if (!names.length) return; // without the disc's sound
    const at = (this.#heard.get(entry.id) ?? 0) % names.length;
    this.#heard.set(entry.id, at + 1);
    if (!this.#isSpeaking) this.#game.playTune(0);
    this.#isSpeaking = true;
    this.#game.playVoice(names[at]);
    this.#tellHeard(entry);
  }

  /** How far the player has come with the recordings of a piece, and the name of the last one. */
  #tellHeard(entry) {
    if (entry?.codes === undefined) {
      this.#words.setText('heard', null);
      return;
    }
    const names = recordingsOf(entry, this.#game.extras.unheard);
    const count = this.#heard.get(entry.id) ?? 0;
    this.#words.setText('heard', [`${count} / ${names.length}${count ? `   ${names[count - 1]}` : ''}`]);
  }

  /** The title's music comes back. */
  #beQuiet() {
    if (!this.#isSpeaking) return;
    this.#isSpeaking = false;
    this.#game.playVoice(null);
    this.#game.playTune(TITLE_MUSIC);
  }

  update() {
    super.update();
    if (!this.frame.isInside) this.#beQuiet();
  }

  close(how) {
    this.#beQuiet();
    super.close(how);
  }
}
