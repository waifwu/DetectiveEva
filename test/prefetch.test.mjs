// What is loaded ahead of time: what the look ahead finds, the window that is kept loading, and the start of the page.
// Run with: node --test test/
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { LookAhead, needKey, placeOf } from '../engine/lookahead.mjs';
import { Stage } from '../engine/stage.mjs';
import { Silence, Story } from '../engine/story.mjs';
import { pageModules, withPreloads } from '../preloads.mjs';
import { Prefetcher, WINDOW } from '../web/prefetch.mjs';
import { CHAPTERS } from './chapters.mjs';
import { blankPicture, readScript } from './files.mjs';

const ROUTES = JSON.parse(readFileSync(new URL('./story-route.json', import.meta.url), 'utf8'));
const nextTurn = () => new Promise((resolve) => { setImmediate(resolve); });

/** Plays a chapter along its stored route with everything loaded ahead at once. Gives what wasn't there when it was asked for. */
async function follow(chapter, messages) {
  const look = new LookAhead({ script: readScript });
  const have = new Set();
  const load = Object.fromEntries(Object.keys(WINDOW).map((kind) => [kind, async (name) => { have.add(needKey(kind, name)); }]));
  const prefetcher = new Prefetcher({ look: (place) => look.run(place), load });
  const seen = { asked: 0, missed: [], messages: 0, kinds: new Set() };
  let isDue = true;
  const ask = (kind, name) => {
    seen.asked += 1;
    seen.kinds.add(kind);
    if (!have.has(needKey(kind, name))) seen.missed.push(needKey(kind, name));
    prefetcher.took(kind, name);
  };
  class Ear extends Silence {
    voice(name) { ask('voice', name); }
    music(n) { if (n) ask('music', n); }
    jingle(n) { ask('jingle', n); }
    sound(_, n) { ask('effect', n); }
  }
  let isOn = false;
  const story = new Story({
    script: readScript,
    stage: new Stage((path) => { if (isOn) ask('picture', path); return blankPicture(); }),
    audio: new Ear(),
    random: () => 0,
    listen(event, { id }) {
      if (event === 'cutscene') ask('scene', id);
      if (event === 'fight') ask('fight', id);
      if (event === 'message') seen.messages += 1;
      isDue ||= event === 'message' || event === 'cutscene';
    },
  });
  story.playsFights = false;
  story.playsOpening = false;
  story.start({ name: CHAPTERS[chapter - 1].start });
  isOn = true;
  const answers = ROUTES[chapter][Symbol.iterator]();
  for (let step = 0; !story.over && seen.messages < messages; step += 1) {
    if (isDue || story.request || prefetcher.isShort) {
      isDue = false;
      await prefetcher.ahead(placeOf(story));
      await nextTurn();
    }
    if (story.request?.type === 'save') story.answer();
    else if (story.request) story.answer(answers.next().value.answer ?? undefined);
    else if (story.window.waiting) story.press();
    story.update();
    if (step % 20 === 0) await nextTurn();
  }
  return seen;
}

test('nearly everything that the story asks for has been loaded ahead of it', async () => {
  const kinds = new Set();
  for (const [chapter, messages] of [[1, 120], [4, 120], [6, 80]]) {
    const { asked, missed, kinds: had } = await follow(chapter, messages);
    for (const kind of had) kinds.add(kind);
    // A line that is picked by chance can be another one than in the look ahead.
    assert.ok(missed.length <= asked * 0.02, `chapter ${chapter}: ${missed.length} of ${asked}: ${missed.slice(0, 5)}`);
  }
  for (const kind of ['picture', 'voice', 'effect', 'music', 'scene', 'fight']) assert.ok(kinds.has(kind), kind);
});

test('the look ahead changes nothing in the story, and there is none where nobody can go on from', async () => {
  const story = new Story({ script: readScript, stage: new Stage(blankPicture) });
  assert.equal(placeOf(story), null);
  story.start({ name: CHAPTERS[0].start });
  while (!story.window.waiting) story.update();
  const before = JSON.stringify(story.save());
  const { needs } = await new LookAhead({ script: readScript }).run(placeOf(story));
  assert.ok(needs.length > 20);
  assert.deepEqual(needs.map(({ far }) => far), needs.map(({ far }) => far).sort((a, b) => a - b), 'the nearest first');
  assert.equal(new Set(needs.map(({ key }) => key)).size, needs.length);
  assert.equal(JSON.stringify(story.save()), before);
});

test('a way that ends before the question that it was to answer is given up', async () => {
  const script = (path) => (path === 'adv/t' ? '「はい」\n「おわり」' : readScript(path));
  const story = new Story({ script, stage: new Stage(blankPicture) });
  story.start({ name: 't' });
  while (!story.window.waiting) story.update();
  const { needs, isWhole } = await new LookAhead({ script }).run({ ...placeOf(story), answer: { value: 0 } });
  assert.deepEqual([needs, isWhole], [[], true]);
});

// The window

const need = (kind, name) => ({ kind, name, key: needKey(kind, name) });

/** A prefetcher whose loads end when the test says so. */
function makePrefetcher(needs, { isWhole = true, ...options } = {}) {
  const page = { log: [], looks: [], running: new Map(), needs, isWhole };
  const load = Object.fromEntries(Object.keys(WINDOW).map((kind) => [kind, (name) => new Promise((resolve, reject) => {
    page.log.push(needKey(kind, name));
    page.running.set(needKey(kind, name), { resolve, reject });
  })]));
  page.end = async (key, how = 'resolve') => {
    page.running.get(key)[how](new Error('gone'));
    page.running.delete(key);
    await nextTurn();
  };
  page.endAll = async () => { while (page.running.size) await page.end([...page.running.keys()][0]); };
  page.prefetcher = new Prefetcher({
    look: async (place) => { page.looks.push(place); return { needs: page.needs, isWhole: page.isWhole }; }, load, ...options,
  });
  return page;
}

test('two things load at a time, the nearest first, and one that fails holds nothing up', async () => {
  const page = makePrefetcher(['a', 'b', 'c', 'd'].map((name) => need('picture', name)));
  await page.prefetcher.ahead('here');
  assert.deepEqual(page.log, ['picture a', 'picture b']);
  await page.end('picture b', 'reject');
  assert.deepEqual(page.log, ['picture a', 'picture b', 'picture c']);
  await page.endAll();
  assert.equal(page.log.length, 4);
});

test('pictures and voices do not wait for a scene, and a scene does not wait for a tune', async () => {
  const page = makePrefetcher([need('music', 1), need('scene', 101), need('picture', 1), need('voice', 1), need('voice', 2)]);
  await page.prefetcher.ahead('here');
  assert.deepEqual(page.log, ['picture 1', 'voice 1', 'scene 101']);
  await page.end('picture 1');
  assert.deepEqual(page.log.slice(3), ['voice 2']);
  await page.end('scene 101');
  assert.deepEqual(page.log.slice(4), ['music 1']);
});

test('no more than a window of each kind loads, and it moves on when the story takes something', async () => {
  const page = makePrefetcher(Array.from({ length: 40 }, (_, i) => [need('picture', i), need('voice', i)]).flat());
  await page.prefetcher.ahead('here');
  await page.endAll();
  const count = (kind) => new Set(page.log.filter((key) => key.startsWith(kind))).size;
  assert.deepEqual([count('picture'), count('voice')], [WINDOW.picture, WINDOW.voice]);
  page.prefetcher.took('voice', 2);
  await page.endAll();
  assert.deepEqual([count('picture'), count('voice')], [WINDOW.picture + 3, WINDOW.voice + 3]);
  page.prefetcher.took('voice', 1); // it is behind already
  page.prefetcher.took('voice', 'unknown');
  await page.endAll();
  assert.equal(count('voice'), WINDOW.voice + 3);
});

test('it can pass over a kind, stops when the story ends, and says when the end of what it knows is near', async () => {
  let hears = false;
  const page = makePrefetcher([need('voice', 1), need('picture', 1), need('picture', 2), need('picture', 3)], {
    isWhole: false, wants: ({ kind }) => hears || kind !== 'voice',
  });
  await page.prefetcher.ahead('here');
  assert.deepEqual([page.log, page.prefetcher.isShort], [['picture 1', 'picture 2'], false]);
  page.prefetcher.took('picture', 1);
  assert.equal(page.prefetcher.isShort, true);
  page.prefetcher.clear();
  await page.endAll();
  assert.deepEqual([page.log.length, page.prefetcher.isShort], [2, false]);
  hears = true;
  await page.prefetcher.ahead(null);
  assert.deepEqual(page.looks, ['here']);
});

test('of the places that come while it looks only the last one counts', async () => {
  const page = makePrefetcher([need('picture', 1)]);
  const first = page.prefetcher.ahead('one');
  page.prefetcher.ahead('two');
  page.prefetcher.ahead('three');
  await first;
  assert.deepEqual(page.looks, ['one', 'three']);
});

test('a look that fails does not keep the next one from being taken', async () => {
  const looks = [];
  const prefetcher = new Prefetcher({ load: {}, look: async (place) => {
    looks.push(place);
    if (looks.length === 1) throw new Error('gone');
    return { needs: [], isWhole: true };
  } });
  await assert.rejects(prefetcher.ahead('one'), /gone/);
  await prefetcher.ahead('two');
  assert.deepEqual(looks, ['one', 'two']);
});

// The head of the page

test('the page names all its program files and its first data in its head', () => {
  const modules = pageModules();
  for (const address of modules) assert.ok(existsSync(fileURLToPath(new URL(`..${address}`, import.meta.url))), address);
  for (const address of ['/web/game.mjs', '/engine/story.mjs', '/web/vendor/three/three.core.js']) assert.ok(modules.includes(address));
  assert.ok(!modules.some((address) => address.startsWith('/test/')));

  const html = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  const links = (page, rel) => [...page.matchAll(/<link rel="(\w+)"[^>]* href="([^"]+)"/g)].filter(([, one]) => one === rel).map(([, , href]) => href);
  const page = withPreloads(html);
  assert.deepEqual(links(page, 'modulepreload'), modules);
  assert.deepEqual(links(page, 'preload'), ['/scripts.json', '/extras.json', '/3d.json']);
  assert.ok(page.indexOf('modulepreload') < page.indexOf('</head>'));
  // For the texts, which depend on the language, see language.test.mjs.
});
