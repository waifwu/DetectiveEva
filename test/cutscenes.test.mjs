// Runs all 49 cutscenes with their models, sounds as long as the real ones, and nothing on a screen:
// once step by step, and once skipped as early as the player could.
import assert from 'node:assert/strict';
import test from 'node:test';

import { Stage } from '../engine/stage.mjs';
import { Story } from '../engine/story.mjs';
import { createAssets } from './assets.mjs';
import { Clock } from './clock.mjs';
import { listScripts, picture, readScript } from './files.mjs';

const SECOND = 60;
const LONGEST = 8 * 60 * SECOND; // 509 has 7.5 minutes
const LATEST_SKIP = 10 * SECOND; // from the start to the end of a skipped scene
const BACK = 'back'; // to the line after `<battle>`

/**
 * What comes after each scene. With `set` a line of the story script goes before it, and
 * `answers` are for the menus.
 */
const SCENES = [
  { id: 100, next: BACK },
  { id: 101, next: 'battle 1' },
  { id: 102, next: BACK },
  { id: 103, next: BACK },
  { id: 104, next: BACK },
  { id: 105, next: 'battle 108' },
  { id: 106, next: BACK },
  { id: 106, set: 'n[13]=2', next: BACK }, // the fight before was lost
  { id: 107, next: BACK },
  { id: 108, next: 'battle 2' },
  { id: 109, next: 'battle 101' },
  { id: 201, next: BACK },
  { id: 202, next: 'battle 6' },
  { id: 203, next: BACK },
  { id: 203, set: 'n[13]=2', next: BACK },
  { id: 204, next: BACK },
  { id: 205, next: 'battle 5' },
  { id: 206, next: 'battle 3' },
  { id: 301, next: BACK },
  { id: 302, next: BACK },
  { id: 303, next: BACK },
  { id: 304, next: BACK },
  { id: 305, next: 'adv/06/05' },
  { id: 306, next: 'adv/06/06' },
  { id: 307, next: 'battle 11' },
  { id: 308, next: 'battle 21' },
  { id: 309, next: 'battle 10' },
  { id: 401, next: BACK },
  { id: 403, next: BACK },
  { id: 405, next: BACK },
  { id: 406, next: BACK },
  { id: 407, next: 'gameover' },
  { id: 407, set: 'f[7046]=1', next: 'gameover' },
  { id: 407, set: 'f[7047]=1', next: 'gameover' },
  { id: 408, next: 'battle 12' },
  { id: 409, next: 'adv/07/05' },
  { id: 410, next: BACK },
  { id: 411, next: BACK },
  { id: 412, next: BACK },
  { id: 413, next: 'battle 13' },
  { id: 501, answers: [0, 0], next: 'adv/15/01/03' },
  { id: 502, next: BACK },
  { id: 503, next: BACK },
  { id: 504, next: 'battle 15' },
  { id: 505, next: 'adv/15/03' },
  { id: 506, next: BACK },
  { id: 507, next: BACK },
  { id: 508, next: 'battle 509' },
  { id: 509, next: 'battle 19' },
  { id: 510, next: 'battle 20' },
  { id: 511, next: BACK },
  { id: 512, next: BACK },
  { id: 513, next: BACK },
];
const NOT_SKIPPED = new Set([100, 107, 204, 501]); // without `<3devent start>`

const finite = (numbers) => [...numbers].every(Number.isFinite);

/** Damaged numbers in one place of the world soon spread to the picture. */
function checkWorld({ world, location }) {
  const { camera, characters } = world;
  if (camera) assert.ok(finite([...camera.eye, ...camera.target, camera.fov]), `camera at ${location}`);
  for (const { n, position, turn, scale } of characters) {
    assert.ok(finite([...position, ...turn, ...scale]), `character ${n} at ${location}`);
  }
}

/** Runs one scene from a line of the story. `skip` asks as soon as that is possible, and says no once. */
function run({ id, set = '', answers = [] }, assets, skip) {
  const audio = new Clock();
  const result = { steps: 0, next: null, skippedAt: null, problems: [], requests: [], during: 0 };
  const story = new Story({
    script: (path) => (path === 'adv/t' ? `${set}\n<battle ${id}>\nn[9]=1\n<wait 9999>` : readScript(path)),
    stage: new Stage(picture),
    audio,
    assets,
    random: () => 0.3,
    listen(event, detail) {
      if (['dropped', 'unknown', 'missing'].includes(event)) result.problems.push(`${event} ${detail.name} ${detail.at}`);
      if (!story?.inCutscene) return;
      if (event === 'fight' || event === 'cutscene') result.next = `battle ${detail.id}`;
      if (event === 'over') result.next = detail.where;
    },
  });
  story.playsFights = false; // here a fight is only where a scene leads
  story.start({ name: 't' });
  while (!story.inCutscene) story.update();
  result.next = null;
  let asked = false;
  while (!result.next) {
    assert.ok(result.steps < LONGEST, `scene ${id} still runs at ${story.location}`);
    if (skip && story.canSkipCutscene) {
      story.askToSkip();
      story.update();
      story.answer(asked);
      if (asked) result.skippedAt = result.steps;
      asked = true;
    }
    if (story.request) {
      result.requests.push(story.request.type);
      story.answer(answers.shift());
    } else if (story.window.waiting) story.press();
    const heard = audio.log.length;
    const skipping = story.rushingScene;
    story.update();
    if (skipping && story.rushingScene) result.during += audio.log.length - heard;
    audio.now += 1;
    result.steps += 1;
    if (result.steps % 10 === 0) checkWorld(story);
    if (!story.inCutscene) result.next ??= story.script.name === 'adv/t' ? BACK : story.script.name;
  }
  return Object.assign(result, { story });
}

test('the list has every cutscene', () => {
  const scripts = listScripts('btl').map((name) => Number(name.slice(4, 7))).filter((id) => id >= 100);
  assert.equal(new Set(scripts).size, 49);
  assert.deepEqual([...new Set(SCENES.map(({ id }) => id))], [...new Set(scripts)]);
});

for (const scene of SCENES) {
  const { id, set, next, answers = [] } = scene;
  test(`scene ${id}${set ? ` with ${set}` : ''}`, (t) => {
    const assets = createAssets();
    const played = run({ ...scene, answers: [...answers] }, assets, false);
    const skipped = run({ ...scene, answers: [...answers] }, assets, true);
    t.diagnostic(`${id}${set ? ` ${set}` : ''}: ${played.steps} steps, skipped at ${skipped.skippedAt}, over at ${skipped.steps}`);
    for (const { problems, next: is, story } of [played, skipped]) {
      assert.deepEqual(problems, []); // the original drops no command of these scripts either
      assert.equal(is, next);
      if (!story.inCutscene) {
        assert.equal(story.world.characters.length, 0);
        assert.equal(story.world.place, null);
        assert.equal(story.world.speed, 1);
        assert.equal(story.talk, null);
      }
    }
    assert.ok(played.steps > 5 * SECOND || id === 501, `only ${played.steps} steps`);

    if (NOT_SKIPPED.has(id)) {
      assert.equal(skipped.skippedAt, null);
      assert.equal(skipped.steps, played.steps);
      return;
    }
    assert.notEqual(skipped.skippedAt, null);
    assert.ok(skipped.steps < LATEST_SKIP, `${skipped.steps} steps`);
    assert.equal(skipped.during, 0, 'sounds of the skipped part');
    // Pictures count as seen, and the story goes on with the same numbers.
    assert.deepEqual(skipped.story.variables.save(), played.story.variables.save());
  });
}

test('the effects of a scene end when it is skipped, however long they are', () => {
  for (const { id, effect } of [{ id: 101, effect: 155 }, { id: 102, effect: 157 }]) { // an announcement, and Misato's car
    const audio = new Clock();
    const story = new Story({
      script: (path) => (path === 'adv/t' ? `<battle ${id}>\n<wait 9999>` : readScript(path)),
      stage: new Stage(picture), audio, assets: createAssets(), random: () => 0.3,
    });
    story.playsFights = false;
    let isHeard = false;
    const { sound } = audio;
    audio.sound = (slot, n, options) => {
      isHeard ||= n === effect;
      sound.call(audio, slot, n, options);
    };
    const step = () => {
      story.update();
      audio.now += 1;
    };
    story.start({ name: 't' });
    for (let i = 0; i < 90 * SECOND && !(isHeard && story.canSkipCutscene); i += 1) step();
    assert.ok(isHeard && audio.effects.length > 0, `effect ${effect} of ${id}`);
    story.skipCutscene();
    assert.deepEqual(audio.effects, [], `scene ${id}`);
    const isOver = () => !story.rushingScene || story.request?.type === 'fight';
    for (let i = 0; i < LATEST_SKIP && !isOver(); i += 1) {
      step();
      assert.deepEqual(audio.effects, [], `scene ${id} behind the black`);
    }
    assert.ok(isOver(), `scene ${id} still runs at ${story.location}`);
  }
});

test('the menus of 501 can also lead back to the story', () => {
  // Examine, the second thing, and back at the menu examine again and the first thing.
  const { next, requests, problems } = run({ id: 501, answers: [2, 1, 2, 0] }, createAssets(), false);
  assert.deepEqual({ next, problems }, { next: BACK, problems: [] });
  assert.deepEqual(requests, ['command', 'choice', 'command', 'choice']);
});

test('without the opening the dream leads to scene 101, with the same step of the story', () => {
  const [played, leftOut] = [true, false].map((playsOpening) => {
    const scenes = [];
    const story = new Story({
      script: (path) => (path === 'adv/t' ? '<battle 109>' : readScript(path)),
      stage: new Stage(picture),
      assets: createAssets(),
      random: () => 0.3,
      listen: (event, { id }) => { if (event === 'cutscene') scenes.push(id); },
    });
    story.playsOpening = playsOpening;
    story.start({ name: 't' });
    let steps = 0;
    for (; story.inCutscene !== 101; steps += 1) story.update();
    return { scenes, step: story.variables.number(12), steps };
  });
  assert.deepEqual(played.scenes, [109, 101]);
  assert.ok(played.steps > 90 * SECOND);
  assert.deepEqual(leftOut.scenes, [101]);
  assert.ok(leftOut.steps < 5, `${leftOut.steps} steps`);
  assert.deepEqual([leftOut.step, played.step], [1001000, 1001000]);
});

test('slow motion in 101 stretches the waits', () => {
  const story = new Story({ script: readScript, stage: new Stage(picture), assets: createAssets(), random: () => 0.3 });
  story.start({ name: '00/01' });
  story.cutscene(101);
  const line = () => Number(story.location.split(':')[1]);
  while (line() < 544) story.update();
  let steps = 0;
  for (; line() < 569; steps += 1) story.update();
  // Waits of 15, 20 and 28 and two camera cuts, worked out with the curve of 0x2e9200, which each step
  // reads after it has taken its own length (0x26a5e0, 0x2e89f0). At full speed: 68.
  assert.equal(steps, 155);
});
