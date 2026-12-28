// The story's save prompt (0x2d3850): the question 041, and the files behind a yes.

import { FilePage, HUSH } from './files.mjs';
import { Frame } from './frame.mjs';
import { Question } from './prompts.mjs';
import { Screen } from './screen.mjs';

/** The frame of the save prompt. The plate that leads back asks, too, before the page is left. */
class PromptFrame extends Frame {
  choose(options) {
    return super.choose({ ...options, cancel: () => this.page.leaveFiles() });
  }
}

/**
 * `<save>`: asks, opens the files, and makes sure if the player wants to go on without them. The story goes on with
 * nothing for an answer. The music is gone all the while, and then begins anew (0x2d3610, 0x2d3660).
 */
export class SavePrompt extends Screen {
  static windows = [41];

  #game;
  #answer;
  #top = null; // the question or the frame that is open now

  constructor({ game, answer }) {
    super();
    this.#game = game;
    this.#answer = answer;
  }

  open() {
    this.#game.sound?.hushMusic(HUSH);
    if (this.#top) this.desk.open(this.#top);
    else this.#ask();
  }

  #ask() {
    this.#top = this.desk.open(new Question({
      text: 'ここまでのデータをセーブしますか？',
      about: 'Save your game now?',
      start: 'yes',
      answer: (yes) => (yes ? this.#openFiles() : this.#makeSure()),
    }));
  }

  #makeSure() {
    this.#top = this.desk.open(new Question({
      text: 'セーブを行わずこのままゲームを続けますか？',
      about: 'Go on without saving?',
      start: 'no',
      answer: (yes) => (yes ? this.#finish() : this.#ask()),
    }));
  }

  #openFiles() {
    this.#top = this.desk.open(new PromptFrame({
      name: 'Save',
      pages: [new FilePage({ game: this.#game, kind: 'save', at: 'save' })],
      closed: () => this.#finish(),
    }));
  }

  #finish() {
    this.close();
    this.#answer();
  }

  close(how) {
    if (!this.isOpen) return;
    this.#top?.close(how);
    this.#game.sound?.restartMusic();
    super.close(how);
  }
}
