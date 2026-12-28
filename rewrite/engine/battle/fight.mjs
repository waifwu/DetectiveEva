// A fight as a part of the program: its scripts, what ends it, its windows and its pause (the battle scene, 0x2e9630).
// `NNN/start` sets it up. Once that has ended, the events that it left are tested, and `NNN/end` leads on.

import { threeDigits } from '../digits.mjs';
import { Runner } from '../runner.mjs';
import { Speech } from './speech.mjs';

/** Those that were cut. The story never leads to them, only the page of EXTRA for what was cut. */
export const CUT_FIGHTS = [7, 9, 17, 18];

/** The fights that can be played. All others count as won at once. */
export const READY = new Set([1, 2, 3, 4, 5, 6, 8, 10, 11, 12, 13, 14, 15, 16, 19, 20, 21, ...CUT_FIGHTS]);

const RESULT = 10; // n[10]: what the end script asks
const WON = 1;
const LOST = 2;

export class Fight {
  #starter; // the runner of `NNN/start`, until it is over
  #ender = null;
  #tasks = []; // what has its turn before the characters: the speech, the scripts and the managers, the oldest first
  #points = new Map();

  /** 'script' while `NNN/start` runs, 'fight', and 'end' once it is won or lost. */
  phase = 'script';
  /** 0 as long as it is open, 1 won, 2 lost. */
  result = 0;
  /** The player had enough of it, and it counts as won. */
  givenUp = false;
  /** `{ kind: 'win' | 'lose' | null, name, test, runner }`, the oldest first. */
  events = [];
  /** What `<make>` made that can be seen, in this order: `{ kind, bacillus, closing }`. The page has a window for each. */
  hud = [];
  /** The Talk window (`talk.mjs`), or null. */
  talk = null;
  /** The lines of `<pausehelp>`. */
  help = [];
  /** The player's pause: everything rests, and all sound. */
  paused = false;
  /** A centre text: only the Talk window goes on, and the sound. */
  frozen = false;
  /** The managers of the special fights (`managers.mjs`), or null. */
  music = null;
  bowling = null;
  /** The player's mind in the tutorial, which puts itself here: `{ lastAttack, isSentBack, allows(bit), nextStep() }`. */
  tutorial = null;

  constructor(story, id) {
    this.story = story;
    this.id = id;
    const { assets, audio, steady } = story.world;
    const { random = Math.random, seed = Math.floor(random() * 2 ** 32) } = story;
    this.arena = story.makeArena({ assets, audio, random, seed });
    this.arena.steady = steady;
    this.arena.fight = this;
    this.speech = new Speech(this);
    this.#tasks.push(this.speech);
    this.#starter = this.#run(`${threeDigits(id)}/start`);
  }

  /** What `<btlstate>` carries over. */
  get carry() {
    return this.story.carry;
  }

  // Running

  /** One step, in the original's order: events, scripts, characters, and the Talk window at the end. */
  update() {
    const { arena, story } = this;
    if (this.paused || arena.loadingTables) return;
    if (arena.lacksTables) this.giveUp();
    const dt = arena.speed;
    arena.pad.step();
    if (this.frozen) {
      this.talk?.update(dt); // circle takes the text away
      return;
    }
    this.#watch(dt);
    // What a task makes has its turn in the same step.
    for (const task of this.#tasks) {
      if (task instanceof Runner) this.#give(task, dt);
      else task.update(dt);
      if (story.battle !== this || story.over) return;
    }
    story.stage.update(dt);
    arena.update(dt);
    this.talk?.update(dt);
  }

  /** Its turn for a script. Each has a character of its own that its commands are for. */
  #give(runner, dt) {
    const { arena, story } = this;
    arena.current = runner.current?.gone ? null : runner.current;
    const before = story.runner;
    story.runner = runner;
    runner.timer += dt;
    runner.run(dt);
    runner.current = arena.current;
    if (story.battle === this) story.runner = before;
  }

  #run(name) {
    const runner = new Runner(this.story);
    if (!this.story.open(name, runner)) return null;
    this.#tasks.push(runner);
    return runner;
  }

  finished(runner) {
    runner.over = true;
    if (runner === this.#ender) this.story.leave('title'); // none of the original's ends without leading on
  }

  /** Adds a manager, whose turn comes after everything made before it. */
  add(manager) {
    this.#tasks.push(manager);
    return manager;
  }

  // Events (0x2e9b70, 0x305df0)

  /** They are tested from the step after the one that finds the start script over, and only until one ends the fight. */
  #watch(dt) {
    if (this.#starter) {
      if (!this.#starter.over) return;
      this.#release(this.#starter);
      this.#starter = null;
      return;
    }
    if (this.phase === 'script') this.phase = 'fight';
    if (this.phase !== 'fight') return;
    for (const event of [...this.events]) this.#check(event, dt);
  }

  #check(event, dt) {
    if (event.runner) {
      if (!event.runner.over) return;
      this.#release(event.runner);
      this.#forget(event);
    } else if (event.test(dt)) {
      if (event.kind) this.#end(event.kind === 'win' ? WON : LOST);
      if (event.name) event.runner = this.#run(event.name);
      else this.#runEnd();
      if (event.name && !event.runner) this.#forget(event);
    }
  }

  #forget(event) {
    this.events = this.events.filter((other) => other !== event);
  }

  /** After any of its scripts the characters think again, and those that the script held go on (0x2eaa70). */
  #release(runner) {
    this.#tasks = this.#tasks.filter((task) => task !== runner);
    for (const fighter of this.arena.fighters) {
      fighter.letGoOfScript();
      fighter.mindOff = false;
    }
  }

  // The end (0x2fe6d0)

  /** If it is won and lost in the same step, the later event counts. */
  #end(result) {
    this.phase = 'end';
    this.result = result;
    this.story.variables.setNumber(RESULT, result);
    for (const window of this.hud) window.closing = true;
    if (this.talk) this.talk.closing = true;
    for (const fighter of this.arena.present) fighter.mindOff = true;
  }

  /** The original starts it twice after a draw, to no effect. */
  #runEnd() {
    this.#ender ??= this.#run(`${threeDigits(this.id)}/end`);
  }

  /** The player doesn't want to play this one. It counts as won, also in the middle of the end of a lost one. */
  giveUp() {
    if (this.result === WON) return;
    const { story } = this;
    this.givenUp = true;
    this.resume();
    this.frozen = false;
    if (story.request?.type === 'continue') story.request = null;
    this.#tasks = this.#tasks.filter((task) => !(task instanceof Runner));
    this.#starter = null;
    this.#ender = null;
    this.events = [];
    this.#end(WON);
    this.#runEnd();
  }

  /** `<gameover continue=N>`: fight N again from its beginning, with all that the story knows, or the title (0x34fb20). */
  askToContinue(id) {
    const { story } = this;
    story.runner.stopped = true;
    story.request = {
      type: 'continue',
      id,
      time: Infinity,
      done: (yes) => {
        if (yes) story.fight(id);
        else story.leave('title');
      },
    };
  }

  // The pause (0x346cf0, 0x347130)

  /**
   * Only while the player has the controls, for it is the player's mind that sees START (0x3393d0): not before
   * `<battlebegin>`, not while a script holds the player or a big text stands there, not in death, and not once it is
   * decided. The phase doesn't matter: in fights 5, 10 and 14 the start script still talks when the player can move.
   */
  get canPause() {
    return !this.paused && !this.frozen && this.phase !== 'end' && Boolean(this.arena.player?.thinks);
  }

  pause() {
    if (!this.canPause) return;
    this.paused = true;
    this.story.audio.pauseAll?.();
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    this.story.audio.resumeAll?.();
  }

  // For fighters and their minds

  /** Says something, if it is the moment for it: `{ voice, line, kind, speaker, second, autohide }` (`speech.mjs`). */
  say(request) {
    return this.speech.say(request);
  }

  /** 1 while somebody speaks or types. `what`: 1 a text, 2 a voice, 3 both. */
  speaking(what = 3, speaker = 0) {
    return this.speech.speaking(what, speaker);
  }

  setPoints(name, points) {
    this.#points.set(name, points);
  }

  /** The points of `<point set=NAME>`, each `[x, y, z]`. */
  points(name) {
    return this.#points.get(name) ?? [];
  }
}
