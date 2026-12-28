// What the player could do next, for the hints. A silent copy of the story runs ahead from where it stands and tries
// everything, until the story goes on: in another scene, at a new step, at another question. Nothing is shown or played, and
// the story itself isn't touched.
//
// An investigation goes on once enough has been found out, whoever is asked first, and there are far too many orders to
// try them all. So the copy goes from one discovery to the nearest next one, which soon leads on. Then it looks which
// of the discoveries that needed, and gives the way to the nearest of those that can be made at once.

import { answersTo, placeOf } from './lookahead.mjs';
import { Stage } from './stage.mjs';
import { Silence, Story } from './story.mjs';

const BREATH = 6; // ms that it runs at a time, before the page may draw again
const MOST_RUNS = 60000; // from one question to the next, in all. An investigation takes some thousands
const MOST_FINDS = 150;
const MOST_STEPS = 20000; // from one question to the next

const BAD_ROUTE = 998; // the flag of a story that can only end badly
const STORY_STEP = 12;
const LASTING = 19000; // flags from here on are pictures seen and lines read
/** Numbers that say nothing of how far the player is: answers, cursors, the last scene, the options, playthroughs. */
const PASSING = new Set([0, 1, 2, 3, 4, 5, 6, 10, 11, 14, 21, 22]);
/** Those that begin again in every place: how often something was talked about there. */
const HERE = [30, 38];
/** A number that counts up finds something new only so often, or there would be no end of it. */
const COUNTS = 3;
/** The cage of the Evas: a cutscene, but the player walks in and out of it, and picks from the menu there. */
const CAGE = 501;
const isHere = (index) => index >= HERE[0] && index <= HERE[1];

const READY = { ready: true, missing: false, width: 640, height: 480 };
const PART = /^adv\/(\d\d\/\d\d)(\/)?/;

/** The scene that a script of the story belongs to. In an investigation all its places are one: `01/02/05` is `01/02`. */
export const sceneOf = (script) => PART.exec(script)?.[1] ?? null;
/** Whether a script is a scene that runs by itself, and not a place of an investigation, nor a cutscene. */
const isScene = (script) => PART.exec(script)?.[2] === undefined && sceneOf(script) !== null;

/** The way through the story to one question: what was picked, one after the other. */
const wayTo = (node) => (node.from ? [...wayTo(node.from), node.pick] : []);

export class Guide {
  #story;
  #event = null; // why the way ends here: 'on' or 'bad'
  #scene; // where the search began
  #step;
  #runs;
  #pauseAt;

  /** `script` as for `Story`. `now()` is a clock in ms, and `rest()` lets the page draw. */
  constructor({ script, now = () => performance.now(), rest = () => new Promise((done) => { setTimeout(done); }) }) {
    this.now = now;
    this.rest = rest;
    this.#story = new Story({
      script,
      stage: new Stage(() => READY),
      audio: new Silence(),
      random: () => 0.3,
      listen: (event, detail) => {
        const isShown = (event === 'cutscene' || event === 'fight') && detail.id !== CAGE;
        if (isShown || (event === 'file' && this.#leaves(detail.name))) this.#end('on');
        if (event === 'over') this.#end(detail.where === 'gameover' ? 'bad' : 'on');
      },
    });
    Object.assign(this.#story, { instant: true, playsFights: false, playsOpening: false });
  }

  #leaves(script) {
    return sceneOf(script) !== null && sceneOf(script) !== this.#scene;
  }

  #end(event) {
    this.#event ??= event;
    this.#story.runner.stopped = true;
  }

  /**
   * What to pick from `place` on, see `placeOf`, so that the story goes on. Null if there is no way, or if it isn't found.
   *
   * - `picks`: `{ request, answer, place }` one after the other, as the story asks for them, `place` being where the player
   *   stands. None if the story goes on by itself
   * - `isLast`: after them the story goes on. If not, there is more to find out
   */
  async find(place) {
    this.#runs = 0;
    this.#pauseAt = this.now() + BREATH;
    const story = this.#story;
    this.#scene = null;
    this.#load(place);
    this.#scene = sceneOf(place.inCutscene && place.returnTo ? place.returnTo.script.name : place.state.at.script);
    this.#step = story.variables.number(STORY_STEP);
    const start = this.#run(place);
    if (start.end) return start.end === 'on' ? { picks: [], isLast: true } : null;

    const finds = []; // each with the state before it, its way and what was found
    let node = start;
    for (let i = 0; i < MOST_FINDS; i += 1) {
      const found = await this.#nearest(node, (one, root) => one.end === 'on' || this.#newIn(one, root).length > 0);
      if (!found) return null;
      finds.push({ before: node, way: wayTo(found), end: found.end, facts: found.end ? [] : this.#newIn(found, node) });
      if (found.end) break;
      node = { ...found, from: null };
    }
    if (!finds.at(-1).end) return null;
    if (finds.length === 1) return { picks: finds[0].way, isLast: true };

    const first = this.#firstNeeded(finds);
    if (first.some((find) => find.end)) {
      const found = await this.#nearest(start, (one) => one.end === 'on', { isExact: true });
      if (found) return { picks: wayTo(found), isLast: true };
    }
    const wanted = first.filter((find) => !find.end);
    const has = (one) => !one.end && wanted.some(({ facts }) => facts.every((fact) => this.#holds(one, fact)));
    const found = await this.#nearest(start, (one) => one.end === 'on' || has(one), { isExact: true });
    return found ? { picks: wayTo(found), isLast: found.end === 'on' } : { picks: finds[0].way, isLast: false };
  }

  // Which finds the way on needs

  /** Of the finds without which the last one doesn't lead on, those that need none before them. */
  #firstNeeded(finds) {
    const needs = finds.map(() => null);
    const needsOf = (j) => {
      needs[j] ??= finds.slice(0, j).flatMap((find, i) => (this.#worksWithout(finds[j], find.facts) ? [] : [i]));
      return needs[j];
    };
    const needed = new Set([finds.length - 1]);
    for (const j of needed) for (const i of needsOf(j)) needed.add(i); // a set goes on over what is added meanwhile
    return [...needed].filter((j) => !needsOf(j).length).map((j) => finds[j]);
  }

  /** Whether a find comes about the same way if something wasn't found before. */
  #worksWithout({ before, way, end, facts }, missing) {
    let node = { ...before, flags: before.flags.slice(), numbers: before.numbers.slice() };
    for (const { kind, index, was } of missing) {
      if (kind === 'flag') node.flags[index] = 0;
      else node.numbers[index] = was;
    }
    for (const { answer, at } of way) {
      if (node.end || node.at !== at) return false;
      node = this.#run(node, { answer });
    }
    return end ? node.end === end : !node.end && facts.every((fact) => this.#holds(node, fact));
  }

  #holds({ flags, numbers }, { kind, index, value }) {
    return kind === 'flag' ? Boolean(flags[index]) : numbers[index] === value;
  }

  /** What is known here and wasn't at the `root`. */
  #newIn(node, root) {
    const facts = [];
    for (let i = 0; i < LASTING; i += 1) {
      if (node.flags[i] && !root.flags[i]) facts.push({ kind: 'flag', index: i });
    }
    for (let i = 0; i < node.numbers.length; i += 1) {
      const [was, value] = [root.numbers[i], node.numbers[i]];
      if (value > was && value <= COUNTS && !PASSING.has(i) && !isHere(i)) facts.push({ kind: 'number', index: i, was, value });
    }
    return facts;
  }

  // The search

  /**
   * The nearest place, by the number of picks, that is `wanted`. Two places are the same if the same question is asked
   * there and the same was talked about before, and with `isExact` if also the same is known.
   */
  async #nearest(start, wanted, options) {
    return await this.#search(start, wanted, options) ?? this.#search(start, wanted, { ...options, most: COUNTS });
  }

  /** `most`: how often the same is talked about. Once is enough nearly everywhere. */
  async #search(start, wanted, { isExact = false, most = 1 } = {}) {
    const root = { ...start, from: null };
    const talked = ({ numbers }) => numbers.slice(HERE[0], HERE[1] + 1).map((n) => Math.min(n, most)).join('');
    const known = (node) => (isExact ? this.#newIn(node, root).map(({ index, value = '' }) => `${index}:${value}`) : '');
    const keyOf = (node) => `${node.at} ${talked(node)} ${known(node)}`;
    const seen = new Set([keyOf(root)]);
    let nodes = [root];
    while (nodes.length) {
      const next = [];
      for (const node of nodes) {
        for (const answer of node.answers) {
          if (this.#runs > MOST_RUNS) return null;
          if (this.now() > this.#pauseAt) {
            await this.rest();
            this.#pauseAt = this.now() + BREATH;
          }
          const { at, request, where } = node;
          const one = { ...this.#run(node, { answer }), from: node, pick: { at, request, answer, place: where } };
          if (one.end === 'bad') continue;
          if (wanted(one, root)) return one;
          if (one.end || seen.has(keyOf(one))) continue;
          seen.add(keyOf(one));
          next.push(one);
        }
      }
      nodes = next;
    }
    return null;
  }

  #load({ state, flags, inCutscene, returnTo }) {
    const story = this.#story;
    story.load(state);
    story.variables.flags.set(flags);
    Object.assign(story, { inCutscene, returnTo });
    return story;
  }

  /** On from a place, with an `answer` to what is asked there, to the next question that has several. */
  #run(from, { answer } = {}) {
    const story = this.#load(from);
    if (from.numbers) story.variables.numbers.set(from.numbers);
    this.#runs += 1;
    this.#event = null;
    try {
      if (from.answers) {
        for (let i = 0; !story.request; i += 1) this.#update(i); // the command that asks is read again
        this.#event = null;
        story.answer(answer);
      }
      for (let i = 0; !this.#event && !story.over; i += 1) {
        if (story.request) {
          const answers = answersTo(story.request);
          if (answers.length > 1) break;
          story.answer(answers[0]);
        }
        this.#update(i);
        if (story.variables.flag(BAD_ROUTE)) this.#event = 'bad';
        else if (story.variables.number(STORY_STEP) !== this.#step) this.#event ??= 'on';
      }
    } catch {
      return { end: 'bad' }; // an answer that the player can't give, or an endless loop
    }
    if (this.#event || story.over) return { end: this.#event ?? 'on' };
    const here = placeOf(story);
    const { request, location, variables } = story;
    const at = `${location} ${request.type}`;
    // A scene that asks something further down in its script has gone on, too. What it has asked before comes again above.
    const isFurther = from.answers && isScene(story.script.name) && !['items', 'look'].includes(request.type)
      && here.state.at.pos > from.state.at.pos;
    if (isFurther) return { end: 'on' };
    return {
      ...here, at, request, answers: answersTo(request), numbers: variables.numbers.slice(), where: story.stage.place.text, end: null,
    };
  }

  #update(i) {
    if (i > MOST_STEPS) throw new Error('an endless loop');
    this.#story.runner.stopped = false;
    this.#story.update();
  }
}
