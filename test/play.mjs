// Plays the story without a screen and tries every choice it is offered.
//
//   node test/play.mjs explore [--chapter 1] [--cleared 0] [--seconds 40] [--seed 1] [--write] [--list]
//   node test/play.mjs replay [--chapter 1] [--cleared 0] [--slow 0] [--skip 0] [--english 0] [--spanish 0]
//
// Exploring saves the game at each choice and goes back to try the others. It
// keeps the shortest route found to the end of the chapter, and `--write`
// stores that route for `replay`, which plays it in game time. A chapter is
// reached by first running through the stored routes of the chapters before it.
// `--cleared 1` plays as someone who has finished the game once before, and
// `--slow 8` has every picture arrive 8 frames late, as in a browser. `--skip 1`
// skips every cutscene, but answers the question with no the first time.
// `--english 1` tells the story in English, `--spanish 1` in Spanish.
//
// Cutscenes run without their models here, so commands to characters are dropped.
// `cutscenes.test.mjs` runs them with everything.

import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

import { Stage } from '../engine/stage.mjs';
import { Silence, Story } from '../engine/story.mjs';
import { useTexts } from '../engine/translation.mjs';
import { readTexts } from '../text/texts.mjs';
import { CHAPTERS, endOf } from './chapters.mjs';
import { audioFile, listScripts, picture, pictureFile, readScript } from './files.mjs';
import { walk } from './walk.mjs';

const ROUTES = new URL('./story-route.json', import.meta.url);

const [mode = 'explore'] = process.argv.slice(2);
const setting = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? fallback : Number(process.argv[at + 1]);
};
const chapter = setting('chapter', 1);
const cleared = setting('cleared', 0);
const seconds = setting('seconds', 40);
const seed = setting('seed', 1);
const slow = setting('slow', 0);
const skip = setting('skip', 0);
if (setting('english', 0)) useTexts(readTexts('en'));
if (setting('spanish', 0)) useTexts(readTexts('es'));
const STORY_STEP = 12; // n[12] counts through a chapter: 1001000, 1002000, ...
const HANDFUL = 30;
const PLAYTHROUGHS = 14; // n[14] counts finished playthroughs

const seen = { messages: new Set(), files: new Set(), fights: new Set(), cutscenes: new Set() };
const problems = new Map();
const missing = new Map(); // files asked for that the disc doesn't have
const ends = new Map();
const count = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
const readRoutes = () => (existsSync(ROUTES) ? JSON.parse(readFileSync(ROUTES, 'utf8')) : {});
const routes = readRoutes();

/** Silent, but notes the sounds that aren't there. */
class CheckedSilence extends Silence {
  constructor(note) {
    super();
    this.note = note;
  }
  voice(name) { this.note(audioFile.voice(name)); }
  music(n) { if (n) this.note(audioFile.music(n)); }
  jingle(n) { this.note(audioFile.music(n)); }
  sound(slot, n) { this.note(audioFile.effect(n)); }
}

const CHAPTER_END = 'the end of the chapter';

const loading = [];

/** The picture, or with `--slow` one that is still loading, a new one every time. */
function loadPicture(path) {
  if (!slow) return picture(path);
  const handle = { ready: false, missing: false, width: 0, height: 0 };
  loading.push({ handle, path, left: slow });
  return handle;
}

function loadMore() {
  for (const item of loading) item.left -= 1;
  while (loading[0]?.left <= 0) {
    const { handle, path } = loading.shift();
    Object.assign(handle, picture(path));
  }
}

/** Once at rest, a character shows if and only if the script says so. */
function checkVisible({ location, stage }) {
  for (const { kind, id, visible, layer } of stage.sprites) {
    if (!layer.busy && layer.image && layer.alpha.value !== (visible ? 1 : 0)) {
      count(problems, `${kind} ${id} should be ${visible ? 'visible' : 'hidden'} (${location})`);
    }
  }
}

function answersFor(request) {
  switch (request.type) {
    case 'choice': {
      const all = request.options.map(({ index }) => index);
      return request.cancel ? [...all, -1] : all;
    }
    case 'command': return [0, 1, 2, 3];
    case 'items': return [...request.owned, -1];
    case 'look': return [...request.areas.map(({ id }) => id), 0, -1].map((id) => ({ id, x: 0, y: 0 }));
    case 'question': return request.lines.map((_, index) => index);
    default: return [undefined];
  }
}

function newStory() {
  const run = { finished: null, end: endOf(chapter) };
  const note = (file) => {
    if (!existsSync(file)) count(missing, `${file.split('/').slice(-3).join('/')} (${run.story.location})`);
  };
  run.story = new Story({
    script: readScript,
    stage: new Stage((path) => {
      note(pictureFile(path));
      return loadPicture(path);
    }),
    audio: new CheckedSilence(note),
    random: () => 0.3,
    listen(event, detail) {
      if (event === 'message') seen.messages.add(detail.key);
      if (event === 'fight') seen.fights.add(detail.id);
      if (event === 'cutscene') seen.cutscenes.add(detail.id);
      if (event === 'file') {
        if (detail.name === run.end) run.finished = CHAPTER_END;
        else seen.files.add(detail.name);
      }
      if (event === 'over') run.finished = detail.where === run.end ? CHAPTER_END : `${detail.where} (${detail.at})`;
      if (['unknown', 'missing', 'dropped'].includes(event) && !(event === 'dropped' && run.story.inCutscene)) {
        count(problems, `${event}: ${detail.words?.join(' ') ?? detail.name} (${detail.at})`);
      }
    },
  });
  run.story.playsFights = false; // every fight counts as won
  return run;
}

/**
 * Runs on to the next question or the end. The offer to save at the end of an
 * episode isn't a question: it's closed, since a save made there goes on after it.
 */
function toNextQuestion(run) {
  const { story } = run;
  for (let i = 0; !run.finished; i += 1) {
    if (story.request?.type === 'save') story.answer();
    else if (story.request) return;
    if (i > 100000) run.finished = `stuck (${story.location})`;
    story.update();
  }
}

/** A story standing at the start of the chapter, by the stored routes if there are any. */
function atChapterStart() {
  const run = newStory();
  const { story } = run;
  story.instant = true;
  const before = CHAPTERS.slice(0, chapter - 1).map((_, i) => routes[i + 1]);
  if (before.some((route) => !route)) {
    story.start({ name: CHAPTERS[chapter - 1].start });
    console.log('No route leads here yet, so this starts with a clean memory.');
  } else {
    story.start({ name: CHAPTERS[0].start });
    before.forEach((route, i) => {
      run.end = endOf(i + 1);
      run.finished = null;
      follow(run, route);
    });
    run.end = endOf(chapter);
    run.finished = null;
  }
  if (cleared) story.variables.setNumber(PLAYTHROUGHS, cleared);
  for (const set of Object.values(seen)) set.clear();
  for (const map of [problems, missing]) map.clear();
  seen.files.add(`adv/${CHAPTERS[chapter - 1].start}`);
  return run;
}

/** Gives a route's answers one after the other, without waits. */
function follow(run, route) {
  for (const [i, { at, answer }] of route.entries()) {
    toNextQuestion(run);
    const here = run.finished ?? `${run.story.location} ${run.story.request.type}`;
    if (at !== here) throw new Error(`answer ${i} was given at ${at}, but this is ${here}`);
    run.story.answer(answer ?? undefined);
  }
  toNextQuestion(run);
  if (run.finished !== CHAPTER_END) throw new Error(`the route ran out at ${run.finished ?? run.story.location}`);
}

/**
 * Where the player is and how far along: the same menu counts as a new place
 * once the story has moved on or more clues are in hand.
 */
function placeOf(story) {
  const { flags, numbers } = story.variables;
  let set = 0;
  let progress = 0;
  for (let i = 0; i < 19000; i += 1) {
    if (flags[i]) {
      set = (Math.imul(set, 31) + i) | 0;
      progress += 1;
    }
  }
  const temporary = new Set([0, 1, 3, 4, 5, 6]);
  const counters = numbers.filter((_, i) => !temporary.has(i)).join();
  return { key: `${story.script.name}@${story.commandStart}|${counters}|${set}`, progress };
}

function explore() {
  const run = atChapterStart();
  const { story } = run;
  const known = new Set();
  const options = new Map(); // option -> times taken, whatever the progress
  const steps = new Map(); // story step -> places waiting there
  const random = numbers(seed);
  let best = null;
  let branches = 0;
  const started = Date.now();
  const until = started + seconds * 1000;

  /** Runs to the next question; if the place is new, queues it with all its options. */
  const arrive = (route) => {
    const before = seen.messages.size + options.size;
    toNextQuestion(run);
    if (run.finished) {
      count(ends, run.finished);
      if (run.finished === CHAPTER_END && (!best || route.length < best.length)) best = route;
      return;
    }
    const { key, progress } = placeOf(story);
    if (known.has(key)) return;
    known.add(key);
    const spot = `${story.location} ${story.request.type}`;
    const answers = answersFor(story.request);
    for (const value of answers) {
      const name = `${spot} ${JSON.stringify(value?.id ?? value ?? null)}`;
      if (!options.has(name)) options.set(name, 0);
    }
    const isNew = seen.messages.size + options.size > before;
    const step = story.variables.number(STORY_STEP);
    if (!steps.has(step)) steps.set(step, { fresh: [], rest: [] });
    const places = steps.get(step);
    (isNew ? places.fresh : places.rest).push({ state: snapshot(story), spot, answers, route, progress });
  };

  arrive([]);
  while (Date.now() < until) {
    const place = pickPlace(steps, random);
    if (!place) break;
    for (const value of place.answers) {
      const name = `${place.spot} ${JSON.stringify(value?.id ?? value ?? null)}`;
      count(options, name);
      branches += 1;
      run.finished = null;
      restore(story, place.state);
      story.answer(value);
      arrive([...place.route, { at: place.spot, answer: value ?? null }]);
    }
  }

  const untried = [...options].filter(([, times]) => !times).map(([name]) => name);
  const queued = [...steps.values()].reduce((sum, { fresh, rest }) => sum + fresh.length + rest.length, 0);
  console.log(`${branches} branches in ${((Date.now() - started) / 1000).toFixed(1)} s; ${queued} places still queued.`);
  console.log(`Story steps reached: ${[...steps.keys()].sort((a, b) => a - b).join(' ')}`);
  console.log(`Options tried: ${options.size - untried.length} of ${options.size}. ${untried.join('; ')}`);
  console.log(best ? `Shortest route to the end: ${best.length} answers.` : 'No route to the end was found.');
  if (best && process.argv.includes('--write')) {
    writeFileSync(ROUTES, `${JSON.stringify({ ...readRoutes(), [chapter]: best })}\n`);
  }
  report();
}

/**
 * Half the time the furthest story step, otherwise any step. Within a step, what
 * turned up something new goes first. After that it's half the time the place with
 * the most clues out of a handful, otherwise a random place.
 */
function pickPlace(steps, random) {
  const open = [...steps].filter(([, { fresh, rest }]) => fresh.length || rest.length).sort(([a], [b]) => b - a);
  if (!open.length) return null;
  const [, { fresh, rest }] = open[random() < 0.5 ? 0 : Math.floor(random() * open.length)];
  if (fresh.length) return fresh.pop();
  const pick = () => Math.floor(random() * rest.length);
  let at = pick();
  if (random() < 0.5) {
    for (let i = 0; i < HANDFUL; i += 1) {
      const other = pick();
      if (rest[other].progress > rest[at].progress) at = other;
    }
  }
  const place = rest[at];
  rest[at] = rest.at(-1);
  rest.pop();
  return place;
}

/** Repeatable random numbers from 0 to 1. */
function numbers(start) {
  let state = start >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

/** A save that also works inside cutscenes: it re-reads the command that asked. */
function snapshot(story) {
  const { inCutscene, returnTo } = story;
  return { save: story.save(), inCutscene, returnTo };
}

function restore(story, { save, inCutscene, returnTo }) {
  story.load(save);
  story.inCutscene = inCutscene;
  story.returnTo = returnTo;
  for (let i = 0; !story.request; i += 1) {
    if (i > 10) throw new Error(`a save did not come back to its menu at ${story.location}`);
    story.update();
  }
}

/** Everything the player can see or choose from. */
function onScreen(story) {
  const { request, window, testimony, location } = story;
  const { done, time, ...menu } = request ?? {};
  return JSON.parse(JSON.stringify({ location, menu, window: window.open && window, testimony, stage: story.stage.save() }));
}

function replay() {
  const route = routes[chapter];
  const run = atChapterStart();
  const { story } = run;
  story.instant = false;
  let frames = 0;
  let again = 0; // frames spent replaying a line after a reload
  let next = 0;
  let saves = 0;
  let before = null;
  let declined = null; // the cutscene whose question was answered with no
  let skipped = 0;
  while (!run.finished) {
    if (skip && story.canSkipCutscene) {
      story.askToSkip();
      const yes = declined === story.inCutscene;
      declined = story.inCutscene;
      skipped += yes;
      story.answer(yes);
    } else if (story.request?.type === 'save') {
      // The panel at the end of an episode. A save made here goes on after it.
      const state = JSON.parse(JSON.stringify(story.save()));
      story.answer();
      story.load(state);
      saves += 1;
    } else if (story.canSave && !before) {
      // Reload at every line and menu: the same screen has to come back.
      before = onScreen(story);
      story.load(JSON.parse(JSON.stringify(story.save())));
      saves += 1;
    } else if (story.request || story.window.waiting) {
      checkVisible(story);
      if (before) assert.deepEqual(onScreen(story), before, `reloading at ${story.location} changed the screen`);
      before = null;
      if (story.request) {
        if (next >= route.length) throw new Error(`the route ran out at ${story.location}`);
        const { at, answer } = route[next];
        const here = `${story.location} ${story.request.type}`;
        if (at !== here) throw new Error(`answer ${next} was given at ${at}, but the replay is at ${here}`);
        story.answer(answer ?? undefined);
        next += 1;
      } else story.press();
    }
    loadMore();
    story.update();
    if (before) again += 1;
    else frames += 1;
    if (frames + again > 60 * 60 * 60 * 10) throw new Error(`still going at ${story.location}`);
  }
  count(ends, run.finished);
  console.log(`Replayed ${next} of ${route.length} answers, reloading ${saves} times: ${run.finished}.`);
  if (skip) console.log(`Skipped ${skipped} parts of cutscenes.`);
  console.log(`Waits and typing alone take ${Math.round(frames / 3600)} minutes, without reading or voices.`);
  report();
}

function report() {
  const written = new Map();
  for (const path of listScripts('adv').filter((name) => CHAPTERS[chapter - 1].scripts.test(name))) {
    const text = readScript(path);
    walk(text, {
      message({ id, text: line, pos }) {
        const key = `${path}#${id}`;
        if (!written.has(key)) written.set(key, { path, line, row: text.slice(0, pos).split('\n').length });
      },
    });
  }
  const never = [...written].filter(([key]) => !seen.messages.has(key)).map(([, entry]) => entry);
  const files = new Set([...written.values()].map(({ path }) => path));
  console.log('Plays ended at:');
  for (const [how, times] of [...ends].sort((a, b) => b[1] - a[1])) console.log(`  ${times} x ${how}`);
  const list = (set) => [...set].sort((a, b) => a - b).join(', ');
  console.log(`Fights ${list(seen.fights)}; cutscenes ${list(seen.cutscenes)}.`);
  console.log(`Scripts visited: ${[...files].filter((f) => seen.files.has(f)).length} of ${files.size}; not visited: ${[...files].filter((f) => !seen.files.has(f)).join(', ') || 'none'}`);
  console.log(`Messages shown: ${written.size - never.length} of ${written.size}`);
  for (const [path, entries] of Map.groupBy(never, ({ path }) => path)) {
    console.log(`  ${path}: ${entries.length} never shown, lines ${entries.slice(0, 14).map(({ row }) => row).join(' ')}${entries.length > 14 ? ' ...' : ''}`);
  }
  if (process.argv.includes('--list')) for (const { path, row, line } of never) console.log(`NEVER ${path} ${row} ${line}`);
  for (const [title, map] of [['Problems', problems], ['Files the disc lacks', missing]]) {
    console.log(`${title}: ${map.size || 'none'}`);
    for (const [text, times] of map) console.log(`  ${times} x ${text}`);
  }
}

if (mode === 'replay') replay();
else explore();
