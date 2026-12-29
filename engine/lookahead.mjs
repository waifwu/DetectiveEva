// What the story will ask for next, found without showing or playing anything: a silent copy of it runs on from where it
// stands, with every wait cut short, and notes the pictures, sounds, scenes and fights that it comes to. Where the player
// has to choose, it goes on every way there is, once at each place, the nearest first. Fights count as won.

import { Stage } from './stage.mjs';
import { Silence, Story } from './story.mjs';

/** Commands and lines that it looks ahead, from where the story stands. The longest cutscene, 509, has 800. */
export const HORIZON = 1500;
const WAYS = 48; // that it goes in all
const BREATH = 4; // ms that it runs at a time, before the page may draw again

const READY = { ready: true, missing: false, width: 640, height: 480 };

/** The name of something that is needed: `kind` is 'picture', 'voice', 'effect', 'music', 'jingle', 'scene' or 'fight'. */
export const needKey = (kind, name) => `${kind} ${name}`;

/** Silent, but tells what it is asked for. */
class Listening extends Silence {
  constructor(note) {
    super();
    this.note = note;
  }

  voice(name) { this.note('voice', name); }
  music(n) { if (n) this.note('music', n); }
  jingle(n) { this.note('jingle', n); }
  sound(slot, n) { this.note('effect', n); }
}

/** Every answer that the player could give. */
export function answersTo(request) {
  switch (request.type) {
    case 'choice': return [...request.options.map(({ index }) => index), ...(request.cancel ? [-1] : [])];
    case 'command': return [0, 1, 2, 3];
    case 'look': return [...request.areas.map(({ id }) => id), 0, -1].map((id) => ({ id, x: 0, y: 0 }));
    case 'question': return request.lines.map((_, index) => index);
    case 'items': return [...request.owned, -1];
    default: return [undefined]; // there is only one way on
  }
}

/**
 * Where a story stands, for `lookAhead`, or null where nobody can go on from: in a fight, in the middle of a line, and at
 * the end. Unlike a save it also works in a cutscene.
 */
export function placeOf(story) {
  const { runner, request, savePoint } = story;
  if (!runner.script || story.battle || story.over || story.depth || request?.type === 'skip') return null;
  const here = {
    script: runner.script.name,
    pos: runner.pos,
    blocks: runner.evaluator.blocks,
    slot: story.testimony.slot,
    stack: runner.stack.map(({ script, pos }) => ({ script: script.name, pos })),
    areas: [...story.areas],
    message: 0,
  };
  return {
    state: { ...story.save(), at: request ? savePoint : here }, // what it asks now it will ask again
    flags: story.variables.flags.slice(), // a save leaves out which lines were read
    inCutscene: story.inCutscene,
    returnTo: story.returnTo,
    alone: story.alone,
  };
}

export class LookAhead {
  #story;
  #notes = false; // what comes now counts
  #needs;
  #far;
  #pauseAt; // the time, or 0 for at once
  #horizon;

  /** `script` as for `Story`. `now()` is a clock in ms, and `rest()` lets the page draw. */
  constructor({ script, now = () => performance.now(), rest = () => new Promise((done) => { setTimeout(done); }) }) {
    this.now = now;
    this.rest = rest;
    const note = (kind, name) => this.#note(kind, name);
    this.#story = new Story({
      script,
      stage: new Stage((path) => {
        note('picture', path);
        return READY;
      }),
      audio: new Listening(note),
      random: () => 0.3,
      listen: (event, { id, played }) => {
        if (event === 'cutscene') note('scene', id);
        if (event === 'fight' && !played) note('fight', id);
        this.#far += 1;
        if (this.#far > this.#horizon || this.now() > this.#pauseAt) this.#story.runner.stopped = true;
      },
    });
    Object.assign(this.#story, { instant: true, playsFights: false, playsOpening: false });
  }

  #note(kind, name) {
    if (!this.#notes) return;
    const key = needKey(kind, name);
    const known = this.#needs.get(key);
    if (!known) this.#needs.set(key, { kind, name, key, far: this.#far });
    else known.far = Math.min(known.far, this.#far);
  }

  /**
   * What comes after `place`: `{ needs, isWhole }`. `needs` are `{ kind, name, key, far }`, the nearest first, `far` in
   * commands and lines. `isWhole`: no way went on beyond the horizon. Not to be called again before it is done.
   */
  async run(place, { horizon = HORIZON, ways = WAYS } = {}) {
    this.#needs = new Map();
    this.#horizon = horizon;
    this.#pauseAt = this.now() + BREATH;
    const waiting = [{ ...place, far: 0 }];
    const known = new Set(); // questions whose ways have been taken
    let isWhole = true;
    for (let i = 0; i < ways && waiting.length; i += 1) {
      const nearest = waiting.reduce((best, way) => (way.far < best.far ? way : best));
      waiting.splice(waiting.indexOf(nearest), 1);
      const end = await this.#go(nearest);
      if (end === 'horizon') isWhole = false;
      if (end !== 'question') continue;
      const { request } = this.#story;
      const { script, pos } = this.#story.savePoint;
      if (known.has(`${script} ${pos}`)) continue;
      known.add(`${script} ${pos}`);
      const here = placeOf(this.#story);
      for (const answer of answersTo(request)) waiting.push({ ...here, far: this.#far, answer: { value: answer } });
    }
    return { needs: [...this.#needs.values()].sort((a, b) => a.far - b.far), isWhole: isWhole && !waiting.length };
  }

  /** Follows one way to its next question with several answers: 'question'. Or 'end', or 'horizon'. */
  async #go({ state, flags, inCutscene, returnTo, alone, far, answer }) {
    const story = this.#story;
    this.#notes = false;
    try {
      story.load(state);
      story.variables.flags.set(flags);
      Object.assign(story, { inCutscene, returnTo, alone });
      if (answer) {
        while (!story.request && !story.over) this.#step(); // the command that asks is read again
        story.answer(answer.value);
      }
      this.#notes = true;
      this.#far = far;
      while (!story.over) {
        if (story.request) {
          if (answersTo(story.request).length > 1) return 'question';
          story.answer(answersTo(story.request)[0]);
        }
        this.#step();
        if (this.#far > this.#horizon) return 'horizon';
        if (this.now() > this.#pauseAt) {
          await this.rest();
          this.#pauseAt = this.now() + BREATH;
        }
      }
    } catch {
      // This way doesn't go on: an answer that the player can't give, or an endless loop.
    }
    return 'end';
  }

  #step() {
    this.#far += 1; // so that it comes to an end also where a script only waits
    this.#story.runner.stopped = false;
    this.#story.update();
  }
}
