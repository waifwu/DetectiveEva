// The title: window 043 over the title picture, and the list of chapters (0x35bb40, 0x35c540).

import { TITLE_MUSIC } from '../../engine/title.mjs';
import { titleLabel } from '../../engine/window-labels.mjs';
import { Screen } from './screen.mjs';
import { ListScreen } from './prompts.mjs';

const Z = 1000;
/**
 * The clips of the opening and of what stays, with EXTRA between the others. The original has them only once the story
 * is finished, and 1 and 2 without EXTRA before that. Here it is always there.
 */
const CLIPS = { enter: 5, idle: 4 };
const CONTINUE = 'CONTINUE'; // the original doesn't have it
const PITCH = 38;
const TOP = 100; // the node of NEW GAME. CONTINUE stands over it
/** What is left out of the cell of a word, `[left, top, right, bottom]`: the words stand left of its middle, and cells overlap. */
const RIM = [0, 3, 24, 3];

/**
 * It is open from the first logo on, and follows `game.title`. As long as that isn't `ready` it wants no input: then a
 * press goes to the logos and skips them.
 */
export class TitleMenu extends Screen {
  static windows = [43, 40];

  #game;
  #window = null;
  #resumes; // there is something to continue
  #reached; // the last chapter
  #opensAtOnce;
  #start = null; // what follows once the picture is black
  #hadInput = false; // in the step before

  constructor({ game }) {
    super();
    this.#game = game;
  }

  get wantsInput() {
    return this.#game.title.ready;
  }

  /** While the picture sinks into black, a press makes that end. */
  get settled() {
    return super.settled && !this.#start;
  }

  open() {
    this.#window = null;
    this.#resumes = this.#game.canResume();
    this.#reached = this.#game.reached;
    this.#opensAtOnce = this.#game.title.ready; // after a page that took its place
  }

  /** A page that lay over it may have brought saves: then there is more to choose. */
  #lookAgain() {
    const { active } = this;
    const isBack = active && !this.#hadInput && this.choice;
    this.#hadInput = active;
    if (!isBack || (this.#resumes === this.#game.canResume() && this.#reached === this.#game.reached)) return;
    this.choice.close({ atOnce: true });
    this.choice = null;
    this.#window.instant = true;
    this.#window.close();
    this.windows = [];
    this.open();
  }

  update() {
    const { title } = this.#game;
    this.#lookAgain();
    if (this.#start) {
      if (title.gone) this.#go();
      return;
    }
    if (!this.#window && title.opening) this.#openWords();
    if (this.#window && !this.choice && title.ready && this.settled) this.#begin();
    super.update();
  }

  hurry() {
    if (this.#start) this.#go();
    else super.hurry();
  }

  #go() {
    const start = this.#start;
    this.close({ atOnce: true });
    start();
  }

  #openWords() {
    this.#window = this.openWindow(43, { z: Z, instant: this.desk.calm || this.#opensAtOnce, ...CLIPS });
    // It hangs on NEW GAME, and so it opens and fades with it.
    if (this.#resumes) this.#window.labels.push({ ...titleLabel(CONTINUE, PITCH), lit: false });
  }

  #light({ node, label }) {
    this.#window.lit = new Set([node]);
    for (const one of this.#window.labels) if (one.word === CONTINUE) one.lit = label === CONTINUE;
  }

  // Everything is in its place

  #begin() {
    const game = this.#game;
    game.playTune(TITLE_MUSIC);
    const item = (label, gloss, node, go) => ({ label, gloss, node, go, box: () => this.#boxOf(node) });
    const chooses = this.#reached > 1;
    const items = [
      item('NEW GAME', chooses ? 'Choose where to start' : 'Start the story', 100,
        () => (chooses ? this.#askForChapter() : this.#leave(() => game.start()))),
      item('DATA LOAD', 'Load a save', 101, () => game.menus.openFiles('load')),
      item('EXTRA', 'Pictures, music and cut content', 102, () => game.menus.openExtra()),
      item('OPTION', 'Sound and text', 103, () => game.menus.openFiles('options', { inside: false })), // (0x34dbc0)
    ];
    if (this.#resumes) items.unshift(this.#continueItem());
    this.choose({
      name: 'Title',
      items,
      light: (index) => this.#light(items[index]),
      pick: (index) => items[index].go(),
    });
  }

  #boxOf(node) {
    const [left, top, right, bottom] = this.#window.restBox(node);
    return [left + RIM[0], top + RIM[1], right - RIM[2], bottom - RIM[3]];
  }

  #continueItem() {
    const game = this.#game;
    return {
      label: CONTINUE,
      gloss: 'Back to your last choice',
      box: () => {
        const [left, top, right, bottom] = this.#boxOf(TOP);
        return [left, top - PITCH, right, bottom - PITCH];
      },
      // The save can have gone in the meantime, in another tab.
      go: () => this.#leave(() => game.resume() || game.toTitle()),
    };
  }

  /** The chapters that the player has come to, and the flowchart, which leads to every step in them. */
  #askForChapter() {
    const names = this.#game.extras.chapters.slice(1, this.#reached + 1);
    const hasChart = !this.#game.chart.isEmpty;
    this.desk.open(new ListScreen({
      name: 'Where to start',
      lines: [
        { label: 'はじめから', gloss: 'From the beginning' },
        ...names.map((label, i) => ({ label, gloss: i < 5 ? `Chapter ${i + 1}` : 'The last chapter' })),
        ...(hasChart ? [{ label: 'フローチャート', gloss: 'Any point of your way through the story' }] : []),
      ],
      pick: (chapter) => {
        if (chapter > names.length) this.#game.menus.openChart();
        else this.#leave(() => this.#game.start({ chapter }));
      },
      cancel: () => {},
      back: { x: 552, y: 360 },
    }));
  }

  /** The words vanish, the picture sinks into black, and then the game starts. */
  #leave(start) {
    this.choice.close();
    this.choice = null;
    this.#window.instant = true;
    this.#window.close();
    this.#game.title.leave();
    this.#start = start;
  }
}
