// Fight 1, from the story in chapter 1 and back into it: two arms of a schoolgirl have to be pulled out of Rei.
// The numbers of "as in the original" were measured by running the original's own code with the same seed and input.
// Run with: node --test rewrite/test/
import assert from 'node:assert/strict';
import test from 'node:test';

import { Assets } from '../engine/assets.mjs';
import { padAt, parseInput } from '../engine/battle/pad.mjs';
import { STATE } from '../engine/battle/states.mjs';
import { wrap } from '../engine/battle/turns.mjs';
import { createMatrix, degreesOf, turnOf } from '../engine/matrix.mjs';
import { Stage } from '../engine/stage.mjs';
import { Story } from '../engine/story.mjs';
import { readExtras } from '../extras.mjs';
import { createAssets, readData } from './assets.mjs';
import { Clock } from './clock.mjs';
import { ArmPuller } from './fight-player.mjs';
import { picture, readScript } from './files.mjs';

const SECOND = 60;
const LONGEST = 200 * SECOND;
const HIS_LAST_WORDS = 'snj020010064';
const JINGLE_LOST = 26;
const HEAD = 1001;
const RADIAN = Math.PI / 180;
const REI_LIVES = 9900; // steps from the first one of the minds, 165 s

const near = (value, wanted, by, what) => assert.ok(Math.abs(value - wanted) <= by, `${what}: ${value} is not ${wanted}`);

/** Notes what the story asks of the sound, too. */
class Ear extends Clock {
  heard = [];
  voice(name) { this.heard.push(name); super.voice(name); }
  speak(name) { this.heard.push(name); super.speak(name); }
  jingle(n) { this.heard.push(n); super.jingle(n); }
  pauseAll() { this.held = true; }
  resumeAll() { this.held = false; }
}

/** A story that is about to begin. `scripts` replaces some of the disc's. */
function tell({ seed = 1, scripts = {}, assets = createAssets() } = {}) {
  const audio = new Ear();
  const heard = [];
  const story = new Story({
    script: (path) => scripts[path] ?? readScript(path),
    stage: new Stage(picture),
    audio,
    assets,
    lines: readExtras().lines,
    random: () => 0.3,
    seed,
    listen: (event, detail) => heard.push([event, detail]),
  });
  const troubles = () => heard.filter(([event]) => ['dropped', 'unknown', 'missing'].includes(event)).map(([event, { name, at }]) => `${event} ${name} ${at}`);
  return { story, audio, heard, troubles };
}

function step({ story, audio }) {
  story.update();
  audio.now += 1;
}

function until(game, happens, most = LONGEST) {
  let steps = 0;
  while (!happens()) {
    assert.ok(steps < most, `waits in vain at ${game.story.location}`);
    step(game);
    steps += 1;
  }
  return steps;
}

/** The fight alone, at the first step in which the player can do something. */
function begin(options = {}) {
  const game = tell({ ...options, scripts: { 'adv/t': '<battle 1>', ...options.scripts } });
  game.story.start({ name: 't' });
  until(game, () => game.story.battle?.phase === 'fight');
  const { battle } = game.story;
  const { arena } = battle;
  const [shinji, girl, rei] = [1, 213, 2].map((n) => arena.find(n, -1));
  return { ...game, battle, arena, shinji, girl, rei };
}

/** Lets the player who knows how it is done have the controller. */
function win(game) {
  const { story } = game;
  const { arena } = story.battle;
  const player = new ArmPuller(arena);
  return until(game, () => {
    if (story.battle?.phase === 'fight') arena.pad.set(player.next());
    return story.battle?.phase === 'end';
  });
}

// The story

test('chapter 1 leads into the fight, and a won one leads on', () => {
  const game = tell();
  const { story, troubles } = game;
  story.start({ chapter: 1 });
  until(game, () => {
    if (story.canSkipCutscene && !story.request) {
      story.askToSkip();
      story.update();
      story.answer(true);
    }
    if (story.window.waiting) story.press();
    return story.battle;
  });
  assert.deepEqual([story.battle.id, story.variables.number(11), story.variables.number(10), story.canSave], [1, 1, 0, false]);
  until(game, () => story.battle.phase === 'fight');
  const { battle } = story;
  win(game);
  assert.deepEqual([battle.result, battle.givenUp, story.variables.number(10)], [1, false, 1]);
  assert.ok(battle.arena.fighters.every(({ mindOff }) => mindOff), 'nobody does anything any more');
  until(game, () => !story.battle, 2 * SECOND);
  assert.equal(story.script.name, 'adv/01/02');
  assert.equal(story.variables.number(12), 1001000);
  until(game, () => story.window.waiting || story.request);
  assert.deepEqual([story.over, story.inCutscene, troubles()], [null, null, []]);
});

test('without help Rei dies after 165 seconds, and the player is asked whether to try again', () => {
  const game = begin();
  const { story, audio, battle, rei, troubles } = game;
  const steps = until(game, () => rei.hp === 0);
  near(steps, REI_LIVES - 41, 60, 'steps that she lives'); // she has begun to die before the picture is there
  until(game, () => battle.phase === 'end', 11 * SECOND);
  assert.deepEqual([battle.result, story.variables.number(10), rei.state], [2, 2, STATE.dying]);
  audio.heard = [];
  const wait = until(game, () => story.request, 10 * SECOND);
  near(wait, 300, 5, 'steps of the end');
  assert.deepEqual(audio.heard, [HIS_LAST_WORDS, JINGLE_LOST]);
  assert.deepEqual([story.request.type, story.request.id, story.variables.number(12)], ['continue', 1, 0]);

  story.answer(true);
  assert.notEqual(story.battle, battle);
  until(game, () => story.battle.phase === 'fight');
  const again = story.battle.arena;
  assert.deepEqual([again.find(1, -1).hp, story.variables.number(10)], [100, 0]);
  assert.ok(again.find(2, -1).hp > 95, 'she has begun to lose them again');
  win(game);
  until(game, () => !story.battle, 2 * SECOND);
  assert.deepEqual([story.script.name, story.variables.number(12), troubles()], ['adv/01/02', 1001000, []]);
});

test('files that come late, as in the page, hold up the start and nothing else', async () => {
  const game = tell({
    scripts: { 'adv/t': '<battle 1>' },
    assets: new Assets((path) => new Promise((resolve) => { setImmediate(() => resolve(readData(path))); })),
  });
  const { story } = game;
  story.start({ name: 't' });
  let steps = 0;
  for (; story.battle?.phase !== 'fight'; steps += 1) {
    assert.ok(steps < 20 * SECOND, `waits in vain at ${story.location}`);
    step(game);
    await new Promise(setImmediate);
  }
  assert.ok(steps < 2 * SECOND, `all files of somebody are asked for at once: ${steps} steps`);
  const { arena } = story.battle;
  assert.deepEqual([1, 213, 2].map((n) => arena.find(n, -1).hp > 0), [true, true, true]);
  assert.ok(arena.find(213, -1).arms.every((arm) => arm.player && arm.hp === 100));
  win(game);
});

test('without one of the tables there is no fight, and without the arms it goes on without them', () => {
  const without = (gone) => new Assets((path) => (path === gone ? null : readData(path)));
  for (const table of ['chrparam', 'atkparam', 'cmnparam']) {
    const game = tell({ scripts: { 'adv/t': '<battle 1>' }, assets: without(`prm/${table}.hpd`) });
    game.story.start({ name: 't' });
    until(game, () => game.story.script.name === 'adv/01/02', 3 * SECOND);
    assert.equal(game.story.variables.number(10), 1, 'it counts as won');
  }
  const game = begin({ assets: without('chr/301/mod/301.rp2') });
  for (let i = 0; i < 5 * SECOND; i += 1) step(game);
  assert.equal(game.battle.phase, 'fight');
});

test('no leads to the title', () => {
  const game = begin();
  const { story, rei } = game;
  rei.hp = 1;
  until(game, () => story.request);
  story.answer(false);
  assert.equal(story.over, 'title');
});

test('who stands in the way is struck, and with the last point the fight is lost', () => {
  const game = begin();
  const { story, battle, shinji, girl } = game;
  shinji.hp = 3; // two strikes of two points
  const points = [];
  until(game, () => {
    if (points.at(-1) !== shinji.hp) points.push(shinji.hp);
    if (shinji.state === STATE.idle && girl.state === STATE.idle) {
      const [x, y, z] = girl.position; // on her left, where her first arm strikes
      const angle = girl.yaw + 0.8;
      shinji.setPosition([x - 90 * Math.sin(angle), y, z - 90 * Math.cos(angle)]);
    }
    return shinji.death;
  }, 30 * SECOND);
  assert.deepEqual(points, [3, 1, 0]);
  until(game, () => battle.phase === 'end', 11 * SECOND);
  assert.deepEqual([battle.result, story.variables.number(10)], [2, 2]);
});

test('a player who has had enough gives up, and the story goes on as if it was won', () => {
  for (const lost of [false, true]) {
    const game = begin();
    const { story, battle, rei } = game;
    if (lost) {
      rei.hp = 1;
      until(game, () => story.request);
    }
    story.skipFight();
    assert.deepEqual([battle.givenUp, battle.result, story.request], [true, 1, null]);
    until(game, () => !story.battle, 2 * SECOND);
    assert.deepEqual([story.script.name, story.variables.number(10), story.variables.number(12)], ['adv/01/02', 1, 1001000]);
  }
});

test('in the pause nothing moves and nothing is heard', () => {
  const game = begin();
  const { battle, arena, audio, rei, girl } = game;
  assert.deepEqual(battle.help, ['Ｌ２ボタン・Ｒ２ボタンで「つかむ」', '触手を引き抜いて助けろ！']);
  const now = () => [rei.position, rei.hpFraction, girl.clip.frame, arena.camera.view.eye].flat().join();
  battle.pause();
  const before = now();
  for (let i = 0; i < 100; i += 1) step(game);
  assert.deepEqual([now(), audio.held], [before, true]);
  battle.resume();
  step(game);
  assert.notEqual(now(), before);
  assert.equal(audio.held, false);
});

// As in the original

/** Blows, guards, steps, jumps and a grab into the air. */
const BRAWL = parseInput(`
1-20 ly=-1
25 L1
30 square
45 square
60 square
100 cross
115 cross
130 cross
170-200 circle
175 circle lx=1
205-240 lx=0.6 ly=-0.6
245 triangle
255 cross
290-330 triangle
300 ly=-1 triangle
340 L1
345-420 lx=-0.5 ly=-0.9
430 cross
436 square
470-480 circle
482 circle ly=1
482-500 circle
510-600 ly=-0.7 lx=0.4
610 square
625 cross
660-662 triangle ly=-1
700-760 L2
760 L2 square
764-800 L2
790 L2 cross
830-900 ly=-1 lx=0.2
905 L1
910-960 lx=1
965 square
975 square
985 square
1000-1040 circle
1045-1100 ly=1
1105 cross
`);

/** `[step, state, slot]` of Shinji: each change that he goes through. */
const HIS_STATES = [
  [1, 3, 15], [21, 1, 1], [30, 13, 60], [100, 1, 1], [115, 13, 61], [188, 1, 1], [189, 9, 6], [201, 1, 1], [205, 3, 10],
  [241, 1, 1], [245, 6, 5], [246, 1, 1], [255, 13, 61], [328, 1, 1], [329, 6, 5], [331, 1, 1], [345, 3, 15], [365, 16, 40],
  [423, 1, 1], [430, 13, 61], [503, 1, 1], [510, 3, 10], [601, 1, 1], [610, 13, 60], [631, 16, 40], [689, 1, 1],
  [700, 12, 80], [768, 1, 1], [790, 13, 61], [863, 1, 1], [864, 3, 15], [897, 16, 40], [955, 1, 1], [956, 3, 15],
  [961, 1, 1], [965, 13, 60], [1035, 1, 1], [1036, 9, 6], [1041, 1, 1], [1045, 3, 15],
];
/** `[step, points of Shinji, of the first arm]`: she strikes him three times, he strikes it once. */
const POINTS = [[363, 100, 100], [364, 98, 100], [630, 96, 100], [896, 94, 100], [1009, 94, 75], [1100, 94, 75]];
/** `[step, Shinji, the girl, Rei]`, x and z. */
const PLACES = [
  [200, [2903.9, 611.9], [3013.1, 874.5], [2841.0, 675.8]],
  [500, [2952.2, 705.3], [2944.0, 795.0], [2775.3, 600.8]],
  [800, [2923.3, 694.9], [2944.0, 795.0], [2775.3, 600.8]],
  [1100, [2899.7, 367.4], [2944.0, 795.0], [2775.3, 600.8]],
];

test('with the same input the same happens as in the original', () => {
  const game = begin();
  const { arena, shinji, girl, rei } = game;
  const [states, points, places] = [[], [], []];
  let last = '';
  for (let t = 1; t <= 1100; t += 1) {
    arena.pad.set(padAt(BRAWL, t));
    step(game);
    const now = `${shinji.state}/${shinji.slot}`;
    if (now !== last) states.push([t, shinji.state, shinji.slot]);
    last = now;
    if (POINTS.some(([at]) => at === t)) points.push([t, shinji.hp, girl.arms[0].hp]);
    if (PLACES.some(([at]) => at === t)) places.push([t, ...[shinji, girl, rei].map(({ position: [x, , z] }) => [x, z])]);
    if (t === 25) assert.ok(arena.camera.lockTarget === girl);
    if (t === 26) assert.ok(arena.camera.lockTarget === null, 'the lock lasts as long as the button');
  }
  assert.deepEqual(states, HIS_STATES);
  assert.deepEqual(points, POINTS);
  PLACES.forEach(([t, ...wanted], i) => wanted.forEach((place, who) => place.forEach((part, k) => (
    near(places[i][who + 1][k], part, 2, `step ${t}, ${['Shinji', 'the girl', 'Rei'][who]}`)))));
});

/** `[step, state and slot of the girl, of Rei]`. She strikes with the arm that is in Rei, so Rei is hurt each time. */
const ALONE = [
  [1, 3, 10, 13, 62], [56, 3, 10, 1, 3], [57, 3, 10, 13, 62], [171, 1, 1, 13, 62], [175, 1, 1, 1, 3], [176, 1, 1, 13, 62],
  [245, 3, 10, 13, 62], [294, 3, 10, 1, 3], [309, 1, 1, 1, 3], [311, 13, 61, 16, 65], [400, 13, 61, 1, 2],
  [445, 13, 61, 16, 49], [454, 1, 1, 16, 49], [518, 1, 1, 1, 3], [577, 13, 61, 16, 65],
];

test('left alone, the girl follows Rei and strikes out, step for step as in the original', () => {
  const game = begin();
  const { shinji, girl, rei } = game;
  const found = [];
  let last = '';
  for (let t = 1; t <= 1500; t += 1) {
    step(game);
    const now = [girl, rei].flatMap(({ state, slot }) => [state, slot]);
    if (now.join() !== last && t < 600) found.push([t, ...now]);
    last = now.join();
  }
  assert.deepEqual(found, ALONE);
  near(Math.hypot(girl.position[0] - rei.position[0], girl.position[2] - rei.position[2]), 219.8, 0.3, 'cm between them');
  assert.deepEqual([shinji.hp, girl.hp], [100, 5], 'she strikes past him, and can not be hurt');
});

test('blows at her body are useless, and the fight says what to do instead', () => {
  const game = begin();
  const { battle, arena, shinji, girl, story } = game;
  const { talk } = battle;
  const hitFiveTimes = () => {
    until(game, () => shinji.state === STATE.idle, 5 * SECOND);
    shinji.attack(0);
    step(game);
    for (let i = 0; i < 5; i += 1) {
      arena.touching = null; // it isn't an arm
      girl.takeHit(shinji, 1);
      girl.hitMemory = [];
    }
  };
  hitFiveTimes();
  until(game, () => talk.state === 'typing', 5 * SECOND);
  assert.deepEqual([talk.text, talk.portraitShown], [story.lines[31], false]);
  until(game, () => battle.frozen, 10 * SECOND);
  assert.equal(talk.text, '');
  assert.equal(talk.centre.text, story.lines[138]);
  const before = girl.clip.frame;
  for (let i = 0; i < 3 * SECOND; i += 1) step(game);
  assert.equal(girl.clip.frame, before, 'everybody waits until it has been read');
  arena.pad.set({ circle: 1 });
  until(game, () => !battle.frozen, 5 * SECOND);
  arena.pad.set({});
  hitFiveTimes();
  until(game, () => talk.text === story.lines[32], 5 * SECOND);
  until(game, () => talk.state === 'rest', 10 * SECOND);
  assert.deepEqual([girl.hp, battle.frozen], [5, false]);
});

test('Shinji cries out when he is struck, first in three ways and then in two others, and when he strikes', () => {
  const { battle, shinji, girl } = begin();
  const said = [];
  battle.say = ({ voice }) => { said.push(voice); return true; };
  for (let i = 0; i < 8; i += 1) shinji.takeHit(girl, 1 << i);
  assert.deepEqual(said.splice(0, 3), [34, 35, 36]);
  assert.deepEqual([...new Set(said.splice(0))].sort(), [114, 115]);
  shinji.attack(0);
  assert.equal(said.length, 1);
  assert.ok([116, 117, 118].includes(said[0]), `${said}`);
});

test('Rei turns her head to him while he is near and in front of her', () => {
  const { shinji, girl, rei, ...game } = begin();
  for (const one of [girl, rei]) one.mindOff = true;
  until(game, () => rei.state === STATE.idle && girl.state === STATE.idle, 30 * SECOND);
  /** Where her head looks, in degrees to her left, `after` some steps with him at that place. */
  const looks = (angle, far, after = 60) => {
    for (let i = 0; i < after; i += 1) {
      const [x, y, z] = rei.position;
      shinji.setPosition([x - far * Math.sin(rei.yaw + angle), y, z - far * Math.cos(rei.yaw + angle)]);
      step(game);
    }
    const head = degreesOf(turnOf([0, 0, 0, 1], rei.nodeMatrix(createMatrix(), HEAD))).y;
    return wrap(head * RADIAN - rei.yaw) / RADIAN;
  };
  // The head has only 0.8 of the turn and keeps the rest of its clip, so a few degrees are left.
  near(looks(0.7, 300), 40, 9, 'to her left');
  near(looks(-0.7, 300), -40, 9, 'to her right');
  assert.ok(looks(-0.7, 900, 3) < -25, 'she turns back slowly');
  assert.ok(looks(-0.7, 900) > 0, 'he is too far');
  assert.ok(looks(1.3, 300) < 25, 'he is not before her');
});
