// The music of EXTRA: tab 032 and list 035 (0x35a570).

import { TITLE_MUSIC } from '../../engine/title.mjs';
import { musicKeys } from '../../engine/window-labels.mjs';
import { CHOSEN } from '../../engine/windows.mjs';
import { signOf } from '../pad-bindings.mjs';
import { pagesOf } from '../pages.mjs';
import { BookPage } from './book.mjs';
import { SOUNDS } from './choice.mjs';
import { isGamepad } from './hud/names.mjs';

const NOWHERE = -1; // the cursor is on the tabs
const SONGS = { size: 14, columns: 2, firstBar: 101, firstName: 300, number: 314 };

/** Tunes whose names are Japanese, by number. The others are in English already. */
const TUNES = {
  1: 'A Cruel Angel\'s Thesis',
  3: 'The Rain Moves Off',
  5: 'Premonition',
  6: 'Premonition, version 2',
  10: 'Next Episode',
  12: 'Music box: A Cruel Angel\'s Thesis',
  13: 'Music box: Beethoven\'s Ninth',
  14: 'Music box: Air on the G String',
  18: 'A Life Runs Out',
  20: 'Fanfare',
  21: 'Breaking Will',
  22: 'Blue Moon on the Lake',
};

const tuneInEnglish = ({ number, name }) => TUNES[number] ?? name.normalize('NFKC');

/**
 * `game.playTune` plays one of `game.extras.music`. The title's music is silent as long as the
 * cursor is in the page. In the original the cursor stands still while a tune plays; here another one can be picked.
 */
export class MusicPage extends BookPage {
  static windows = [32, 35, 50];
  static tab = { window: 32, label: '音楽鑑賞', gloss: 'Music' };

  #game;
  #window;
  #playing = null;
  #isInside = false;

  constructor({ game }) {
    super(pagesOf(game.extras.music, SONGS.size));
    this.#game = game;
  }

  open() {
    const device = this.#game.pad?.device; // the window says which keys play and stop
    let words = device === 'touch' ? [] : null;
    if (isGamepad(device)) words = musicKeys(signOf('story', 'confirm', device), signOf('story', 'cancel', device));
    this.#window = this.openWindow(35, { z: 100, words });
    super.open();
    this.choose({
      name: 'Music',
      columns: SONGS.columns,
      items: this.#items,
      light: (index) => { this.#window.lit = new Set(index === NOWHERE ? [] : [SONGS.firstBar + index]); },
      turn: (step) => this.turn(step),
      pick: (index) => this.#pick(this.list[index]),
      cancel: () => (this.#playing === null ? this.back() : this.#play(null)),
    });
    this.#show();
  }

  /** It always starts at the first tune (0x35a8c0). */
  fill() {
    this.choice.change({ items: this.#items, index: 0 });
    this.#show();
  }

  get #items() {
    return this.list.map((song, i) => {
      const isPlaying = song.tune === this.#playing;
      return {
        label: song.name,
        gloss: `${tuneInEnglish(song)}${isPlaying ? ', playing' : ''}`,
        pressed: isPlaying,
        box: () => this.#window.restBox(SONGS.firstBar + i),
      };
    });
  }

  #show() {
    this.#window.setText(SONGS.number, this.number);
    for (let i = 0; i < SONGS.size; i += 1) {
      const song = this.list[i];
      const color = song?.tune === this.#playing ? CHOSEN : null;
      this.#window.setText(SONGS.firstName + i, song ? [{ text: song.name, color }] : null);
    }
  }

  /** Picked again, a tune stops. */
  #pick({ tune }) {
    this.#isInside = true; // a click on the page comes in and picks at once
    if (tune !== this.#playing) return this.#play(tune);
    this.#play(null);
    this.desk.play(SOUNDS.cancel);
    return false;
  }

  /** Null stops it: then it is silent in the page, and outside the title's music comes back. */
  #play(tune) {
    this.#playing = tune;
    this.#game.playTune(tune ?? (this.#isInside ? 0 : TITLE_MUSIC));
    this.choice.change({ items: this.#items });
    this.#show();
  }

  #setInside(isInside) {
    if (isInside === this.#isInside) return;
    this.#isInside = isInside;
    this.#play(null);
  }

  update() {
    super.update();
    this.#setInside(this.frame.isInside);
  }

  close(how) {
    this.#setInside(false);
    super.close(how);
  }
}
