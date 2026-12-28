// The end of a lost fight: the letters 056, and then the question 060 whether to try it again (0x34fb20, 0x2c3b90).
// It starts on yes. No leads to the title. The fight goes on behind it, without its windows.

import { Question } from '../prompts.mjs';
import { Screen } from '../screen.mjs';

const LETTERS_Z = 650;
const QUESTION_Z = -100;
const WAIT = { usual: 150, calm: 30 }; // steps until the letters are in shape. So long nothing can be picked by mistake
const FADE = 100; // steps in which the effects of the fight die away

export class ContinueQuestion extends Screen {
  static windows = [56, 60];

  #game;
  #answer;
  #question = null;
  #age = 0;

  constructor({ game, answer }) {
    super();
    this.#game = game;
    this.#answer = answer;
  }

  open() {
    this.#game.sound?.fadeEffects(FADE);
    this.openWindow(56, { z: LETTERS_Z });
    this.desk.tell('Game over');
    if (this.#question) this.desk.open(this.#question);
  }

  update() {
    super.update();
    if (this.#question || !this.ready) return;
    this.#age += 1;
    // The player may have asked to skip the fight or to leave meanwhile, or opened the options. That comes first.
    if (this.#age < (this.desk.calm ? WAIT.calm : WAIT.usual) || !this.active) return;
    this.#question = this.desk.open(new Question({
      window: 60,
      z: QUESTION_Z,
      text: 'コンティニューしますか？',
      about: 'You lost. Try this fight again?',
      start: 'yes',
      answer: (yes) => {
        this.close();
        this.#answer(yes);
      },
    }));
  }

  /** The letters take six seconds. No key makes them faster. */
  hurry() {}

  close(options) {
    if (!this.isOpen) return;
    super.close(options);
    this.#question?.close(options);
  }
}
