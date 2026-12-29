// One running script: where it is, what it waits for, and what is its own (0x2bb0e0, in fights 0x2ea900).
// The story keeps one for good. A fight has several at a time.

import { splitCommand } from './arguments.mjs';
import { Evaluator } from './expression.mjs';
import { isSingleByte, readMessage, skipBlank } from './source.mjs';

const STACK = 16; // places that a script knows its way back to
const MAX_STEPS = 200000;

/** False for as many steps as given, then true. A negative number is over at once. */
export function countdown(frames) {
  let left = frames;
  return (dt) => {
    if (left <= 0) return true;
    left -= dt;
    return false;
  };
}

export class Runner {
  /** `story` finds the scripts, does the commands and prints the text. */
  constructor(story) {
    this.story = story;
    this.evaluator = new Evaluator(story.variables);
    this.script = null;
    this.pos = 0;
    this.stack = [];
    this.waits = [];
    this.yielded = false;
    this.timer = 0; // frames since the last `<timerreset>`
    this.commandStart = 0;
    /** The line that is being typed in place of the script's own letters: `{ text, next, owed }`, or null. */
    this.translation = null;
    /** In a fight: the end of the script is reached. */
    this.over = false;
    /** In a fight: goes no further, but isn't over either. `<gameover continue=N>` does that. */
    this.stopped = false;
    // In a fight each script has its own of these. A cutscene keeps the first in its world.
    this.current = null; // the character that commands talk to
    this.event = null; // open between `<event>` and `</event>`
    this.points = [];
    this.notes = [];
  }

  get location() {
    const line = this.script ? this.script.text.slice(0, this.pos).split('\n').length : 0;
    return `${this.script?.name}:${line}`;
  }

  /** From the top of a script, with nothing left of the one before. */
  begin(script) {
    this.script = script;
    this.pos = 0;
    this.evaluator.blocks = 0;
    this.stack = [];
    this.translation = null;
    this.yielded = true;
  }

  /** One step: the waits that are over, then commands until there is something to wait for. */
  run(dt) {
    while (this.waits.length) {
      const [wait] = this.waits;
      if (wait.done && !wait.done(dt)) return;
      this.waits.shift();
      wait.action?.();
    }
    this.yielded = false;
    for (let steps = 0; this.#goesOn; steps += 1) {
      if (steps > MAX_STEPS) throw new Error(`endless loop in ${this.location}`);
      this.#step();
    }
  }

  get #goesOn() {
    const { story } = this;
    return !this.waits.length && !this.yielded && !this.over && !this.stopped
      && !story.over && !(story.request && !story.battle) && story.runner === this;
  }

  #step() {
    if (this.translation) {
      this.story.typeOn(this.translation);
      return;
    }
    const { text } = this.script;
    this.pos = skipBlank(text, this.pos);
    const ch = text[this.pos];
    if (ch === undefined) {
      this.endOfFile();
    } else if (ch === '<') {
      this.#command();
    } else if (ch === '[') {
      const end = text.indexOf(']', this.pos);
      this.pos = end < 0 ? text.length : end + 1;
    } else if (ch === '\n') {
      this.pos += 1;
    } else if (this.story.depth === 0 && isSingleByte(ch)) {
      const end = this.evaluator.run(text, this.pos);
      this.pos = end === this.pos ? end + 1 : end;
    } else {
      this.pos += 1;
      this.story.character(ch);
    }
  }

  /** At the first letter of a message: goes on behind its 」, and types `text` instead. */
  retell(text) {
    this.translation = { text, next: 0, owed: 0 };
    this.pos = readMessage(this.script.text, this.pos).end;
  }

  #command() {
    this.commandStart = this.pos;
    const { words, end } = splitCommand(this.script.text, this.pos + 1);
    this.pos = end;
    this.story.command(words);
  }

  // Waiting

  /** Holds the script until `done()` is true, and for the rest of this step. */
  hold(done) {
    this.waits.push({ done });
  }

  /** The next command runs N + 1 steps from now (0x2c2160). */
  holdFrames(frames) {
    this.waits.push({ done: countdown(frames), frames: true });
  }

  /** Runs `action` once the holds before it are over. */
  then(action) {
    if (this.waits.length) this.waits.push({ action });
    else action();
  }

  // Jumps

  include(script) {
    this.#push();
    this.script = script;
    this.pos = 0;
  }

  jump(label) {
    const to = this.script.find(label);
    if (to < 0) this.story.listen('missing', { name: `[${label}]`, at: this.location });
    else this.pos = to;
  }

  /**
   * A part that is left with `<jump>` leaves its way back behind, as in 05/01/01 whenever Rei keeps Shinji out of the west
   * building. When there is no room for more, the script goes on without (0x2b5f00).
   */
  call(label) {
    if (this.script.find(label) >= 0 && this.#hasRoom) this.#push();
    this.jump(label);
  }

  goBack() {
    const back = this.stack.pop();
    if (!back) {
      this.story.finished(this);
      return;
    }
    this.script = back.script;
    this.pos = back.pos;
  }

  endOfFile() {
    this.goBack();
  }

  /** Each file has room of its own, so that one that is included finds its way back in any case. */
  get #hasRoom() {
    const last = this.stack.slice(-STACK);
    return last.length < STACK || last.some(({ script }) => script !== this.script);
  }

  #push() {
    this.stack.push({ script: this.script, pos: this.pos });
  }
}
