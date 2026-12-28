// The menus with which the story goes on: 移動 話す 調べる ファイル (window 015), the lists of places,
// subjects and other choices (039, 040), and the question whether a cutscene should be skipped (060).

import { Screen } from './screen.mjs';
import { ListScreen, Question } from './prompts.mjs';

const COMMANDS = [
  { label: '移動', gloss: 'Move', nodes: [100, 105] },
  { label: '話す', gloss: 'Talk', nodes: [101, 106] },
  { label: '調べる', gloss: 'Examine', nodes: [102, 107] },
  { label: 'ファイル', gloss: 'Files', nodes: [103, 108] },
];

/**
 * Stays open while the story asks for a command or a place, and closes at the first step in which it goes on with
 * something else (0x2c2160, story field 0x69). Within a script of the story the next one starts on the same command (0x2cb900).
 */
export class CommandScreen extends Screen {
  static windows = [15];

  #game;
  #answer = null; // null while the cursor is dead
  #needed; // the last step of the story in which it was asked for

  static ask({ game, answer }) {
    const screen = game.desk.find(this) ?? game.desk.open(new this({ game }));
    screen.#answer = answer;
    return screen;
  }

  constructor({ game }) {
    super();
    this.#game = game;
    this.#needed = game.steps;
  }

  get wantsInput() {
    return this.#answer !== null;
  }

  open() {
    const window = this.openWindow(15, { z: 600, hides: true });
    this.choose({
      name: 'What to do',
      sideways: true,
      index: this.#game.lastCommand,
      items: COMMANDS.map(({ label, gloss, nodes: [plate] }) => ({ label, gloss, box: () => window.restBox(plate) })),
      light: (index) => { window.lit = new Set(COMMANDS[index].nodes); },
      pick: (index) => {
        const answer = this.#answer;
        this.#answer = null;
        this.#game.lastCommand = index;
        answer(index);
      },
    });
  }

  update() {
    const { steps, story } = this.#game;
    if (this.#answer || story.request?.style === 'move') this.#needed = steps;
    if (steps > this.#needed) this.close();
    else super.update();
  }
}

const NAMES = { move: 'Where to go', talk: 'What to talk about', sel: 'Choose' };

/** A choice of the story. The list of places lies over the commands, whose cursor is dead then (0x2cb900). */
export class ChoiceScreen extends ListScreen {
  static windows = [39, 40];

  static ask({ game, request: { options, cancel, style }, answer }) {
    const isMove = style === 'move';
    if (isMove && !game.desk.find(CommandScreen)) game.desk.open(new CommandScreen({ game }));
    return game.desk.open(new this({
      window: isMove ? 39 : 40,
      name: NAMES[style],
      lines: options.map(({ label }) => label),
      pick: (i) => answer(options[i].index),
      cancel: cancel && (() => answer(-1)),
    }));
  }
}

/** Skips a cutscene. It starts on no (0x2f1de0). */
export class SkipQuestion extends Question {
  static windows = [60];

  static ask({ game, answer }) {
    return game.desk.open(new this({
      window: 60,
      z: 100,
      text: 'イベントをスキップしますか？',
      about: 'Skip this scene?',
      start: 'no',
      holds: true,
      answer,
    }));
  }
}
