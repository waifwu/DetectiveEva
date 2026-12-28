// Fight 15, from the story in chapter 5 and back into it: Shinji against Kaworu in the LCL, who has a lot to say. The
// numbers of "as in the original" were measured by running the original's own code with the same places, dice and input.
// Run with: node --test rewrite/test/
import assert from 'node:assert/strict';
import test from 'node:test';

import { Assets } from '../engine/assets.mjs';
import { READY } from '../engine/battle/fight.mjs';
import { padAt, parseInput } from '../engine/battle/pad.mjs';
import { STATE } from '../engine/battle/states.mjs';
import { turnOfYaw } from '../engine/battle/turns.mjs';
import { Stage } from '../engine/stage.mjs';
import { Story } from '../engine/story.mjs';
import { readExtras } from '../extras.mjs';
import { Filters } from '../web/three/filters.mjs';
import { focusOf } from '../web/windows/hud/focus.mjs';
import { controlsOf } from '../web/windows/hud/glosses.mjs';
import { DEVICES } from '../web/windows/hud/names.mjs';
import { createAssets, readData } from './assets.mjs';
import { Clock } from './clock.mjs';
import { picture, readScript } from './files.mjs';
import { LclPlayer } from './lcl-player.mjs';

const SECOND = 60;
const LONGEST = 120 * SECOND;
/** The talk of the two, and what he cries when he is struck. */
const TALK = [92, 25, 93, 26, 94, 27, 95, 28, 96, 29, 97].map((n, i) => `${i % 2 ? 'kwr' : 'snj'}01500${n}`);
const CRY = 'snj02001030';
const CRY_ON_GUARD = 'snj02001029';
const COMES_BACK = 442; // the effect

const near = (value, wanted, by, what) => assert.ok(Math.abs(value - wanted) <= by, `${what}: ${value} is not ${wanted}`);

/** Notes what the fighters say. */
class Ear extends Clock {
  heard = [];
  speak(name) { this.heard.push(name); super.speak(name); }
}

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
  return { story, audio, troubles };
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

/** What the tests want to know of a fight that runs. */
function look(game) {
  const { battle } = game.story;
  const { arena } = battle;
  return { ...game, battle, arena, shinji: arena.find(5, -1), kaworu: arena.find(4, -1) };
}

/** The fight alone, at the first step in which the player can do something. */
function begin(options = {}) {
  const game = tell({ ...options, scripts: { 'adv/t': '<battle 15>' } });
  game.story.start({ name: 't' });
  until(game, () => game.story.battle?.phase === 'fight');
  return look(game);
}

/** Lets a player who knows how it is done have the controller, until the fight is decided. */
function play(game) {
  const { battle } = game.story;
  const player = new LclPlayer(battle.arena);
  return until(game, () => {
    if (battle.phase === 'fight') battle.arena.pad.set(player.next());
    return battle.phase === 'end';
  });
}

function goesOn(game) {
  const { story, troubles } = game;
  until(game, () => story.battle?.id !== 15, 2 * SECOND);
  until(game, () => story.inCutscene, SECOND);
  assert.match(story.location, /btl\/505/);
  assert.deepEqual([story.over, story.request, troubles()], [null, null, []]);
}

// The story

test('chapter 5 leads into the fight, and a won one leads on', () => {
  const game = tell({ scripts: { 'adv/t': '<battle 504>' } });
  const { story, audio } = game;
  assert.ok(READY.has(15));
  story.start({ name: 't' });
  until(game, () => {
    if (story.canSkipCutscene && !story.request) {
      story.askToSkip();
      story.update();
      story.answer(true);
    }
    return story.battle;
  });
  assert.deepEqual([story.battle.id, story.variables.number(11), story.variables.number(10)], [15, 15, 0]);
  until(game, () => story.battle.phase === 'fight');
  const { battle, shinji, kaworu } = look(game);
  assert.deepEqual([shinji.hp, kaworu.hp], [8, 7]);
  audio.heard = [];
  play(game);
  assert.deepEqual([battle.result, battle.givenUp, story.variables.number(10)], [1, false, 1]);
  assert.deepEqual([kaworu.hp, shinji.hp > 0], [0, true]);
  assert.deepEqual(audio.heard.filter((name) => ![CRY, CRY_ON_GUARD].includes(name)), TALK, 'all of it, each part once');
  goesOn(game);
});

test('who does nothing falls after eight blows, and the story goes on just the same', () => {
  const game = begin();
  const { story, audio, battle, shinji, kaworu } = game;
  const points = [];
  const steps = until(game, () => {
    if (points.at(-1) !== shinji.hp) points.push(shinji.hp);
    return battle.phase === 'end';
  });
  assert.deepEqual(points, [8, 7, 6, 5, 4, 3, 2, 1, 0]);
  assert.ok(steps > 25 * SECOND, `${steps} steps`);
  assert.deepEqual([battle.result, story.variables.number(10), kaworu.hp], [2, 2, 7]);
  assert.deepEqual(audio.heard.slice(-8), Array(8).fill(CRY));
  goesOn(game);
});

test('a player who has had enough gives up, and the story goes on as if it was won', () => {
  const game = begin();
  const { story, battle } = game;
  story.skipFight();
  assert.deepEqual([battle.givenUp, battle.result, story.variables.number(10)], [true, 1, 1]);
  goesOn(game);
});

test('files that come late, as in the page, hold up the start and nothing else', async () => {
  const asked = new Set();
  const game = tell({
    scripts: { 'adv/t': '<battle 15>' },
    assets: new Assets((path) => new Promise((resolve) => {
      asked.add(path);
      setImmediate(() => resolve(readData(path)));
    })),
  });
  const { story } = game;
  story.start({ name: 't' });
  let steps = 0;
  for (; story.battle?.phase !== 'fight'; steps += 1) {
    assert.ok(steps < 20 * SECOND, `waits in vain at ${story.location}`);
    step(game);
    await new Promise(setImmediate);
  }
  assert.ok(steps < 3 * SECOND, `all files of somebody are asked for at once: ${steps} steps`);
  const before = [...asked];
  assert.ok(before.some((path) => path.includes('442')), 'the effect is not loaded only when he vanishes');
  play(game);
  assert.equal(story.variables.number(10), 1);
});

// The two

test('with one point left Kaworu feels no blow until he has said all that he has to say', () => {
  const game = begin();
  const { battle, shinji, kaworu, audio } = game;
  shinji.mindOff = true;
  kaworu.mindOff = true;
  audio.heard = [];
  shinji.attack(0);
  shinji.commit();
  const strike = () => {
    kaworu.hitMemory = [];
    return kaworu.takeHit(shinji, 1);
  };
  assert.equal(kaworu.isTalking, false);
  assert.deepEqual(Array.from({ length: 7 }, strike), [1, 1, 1, 1, 1, 1, 2]);
  assert.deepEqual([kaworu.hp, kaworu.isTalking, kaworu.death], [1, true, null]);
  until(game, () => audio.heard.length === TALK.length);
  assert.equal(strike(), 2, 'the last part still sounds');
  until(game, () => !kaworu.isTalking, 20 * SECOND);
  assert.deepEqual(audio.heard, TALK);
  assert.equal(strike(), 1);
  assert.deepEqual([kaworu.hp, kaworu.isTalking], [0, false]);
  until(game, () => battle.phase === 'end', SECOND);
  assert.equal(battle.result, 1);
});

test('a guard doesn\'t help Shinji, he only cries differently', () => {
  const game = begin();
  const { shinji, kaworu, audio } = game;
  audio.heard = [];
  kaworu.attack(0);
  kaworu.commit();
  const strike = () => {
    shinji.hitMemory = [];
    shinji.takeHit(kaworu, 1);
    step(game);
    const cries = audio.heard;
    audio.heard = [];
    until(game, () => !game.battle.speaking(), 10 * SECOND);
    return cries;
  };
  for (const one of [shinji, kaworu]) one.mindOff = true;
  assert.deepEqual([strike(), shinji.hp], [[CRY], 7]);
  shinji.guard();
  shinji.commit();
  assert.equal(shinji.state, STATE.guard);
  assert.deepEqual([strike(), shinji.hp], [[CRY_ON_GUARD], 6]);
});

test('Shinji is always in the middle of the place, and after a jump his lock comes back', () => {
  const game = begin();
  const { arena, shinji, kaworu } = game;
  kaworu.mindOff = true;
  const distance = () => Math.hypot(...kaworu.position);
  const before = distance();
  const holds = (pad, steps) => {
    for (let i = 0; i < steps; i += 1) {
      arena.pad.set({ l1: 1, ...pad });
      step(game);
    }
  };
  holds({ ly: -1 }, SECOND);
  near(before - distance(), 247, 2, 'cm nearer');
  assert.deepEqual([shinji.position, arena.camera.lockTarget], [[0, 0, 0], kaworu]);
  holds({ triangle: 1 }, 3);
  assert.deepEqual([shinji.state, arena.camera.lockTarget], [STATE.jump, null]);
  holds({}, 80);
  assert.deepEqual([shinji.state, arena.camera.lockTarget], [STATE.idle, kaworu]);
});

test('grabbing and dodging do nothing here, and the help doesn\'t speak of them', () => {
  const game = begin();
  const { arena, shinji, kaworu } = game;
  kaworu.mindOff = true;
  const holds = (pad) => {
    for (let i = 0; i < 20; i += 1) {
      arena.pad.set(pad);
      step(game);
    }
    return shinji.state;
  };
  assert.equal(holds({ l2: 1 }), STATE.idle);
  assert.equal(holds({ circle: 1, lx: 1 }), STATE.walk);
  assert.equal(holds({ circle: 1, l2: 1, ly: -1 }), STATE.walk);
  for (const device of DEVICES) {
    assert.doesNotMatch(controlsOf(15, device).map(({ does }) => does).join(), /grab|throw|dodge|special/i);
  }
});

// As in the original

/** Puts both at a place, with nothing left of what they did, and the dice at their beginning. */
function arrange({ from, hp, seed = 5 }) {
  const game = begin();
  const { arena, shinji, kaworu } = game;
  for (const one of [shinji, kaworu]) one.mindOff = true;
  for (let i = 0; i < 100; i += 1) step(game);
  arena.dice.seed(seed);
  [[0, 0, 0, 0], from].forEach(([x, y, z, yaw], i) => {
    const one = [shinji, kaworu][i];
    one.setPosition([x, y, z]);
    one.setTurn(turnOfYaw(yaw));
    one.forceIdle();
    one.slot = 99; // so that idle begins anew
    one.hp = hp[i];
    one.mindOff = false;
  });
  kaworu.mind.clear();
  kaworu.mind.toIdle();
  arena.camera.lcl();
  return game;
}

/** The steps in which something changes, as `[step, ...values]`. */
function changesOf(values) {
  const found = [];
  let last = '';
  return { found, note(t) {
    const now = values();
    if (now.join() !== last) found.push([t, ...now]);
    last = now.join();
  } };
}

const FAR = [0, 0, -600, 3.1];
const APPROACH = '430-486 L1 ly=-1';
const BEFORE = [[1, 1, 1], [62, 3, 13], [123, 1, 1], [184, 3, 15], [245, 3, 13], [366, 1, 1], [452, 3, 15]];
const HURT = BEFORE.map(([t, state, slot]) => [t, state, slot === 1 ? 2 : slot]); // with one point he stands differently
const RUNS = [
  {
    what: 'who waits', from: FAR, hp: [8, 7], input: '', steps: 700,
    shinji: [[1, 1, 1], [538, 16, 40], [611, 1, 1]],
    kaworu: [...BEFORE, [456, 1, 1], [487, 13, 60], [590, 1, 1], [605, 3, 13], [666, 1, 1]],
    points: [[1, 8, 7], [537, 7, 7]],
    glows: [[1, false], [368, true], [452, false]],
    places: { 60: [0, -4.6, -600], 250: [0, -2.1, -499.2], 400: [-37.9, 7.6, -144.9], 700: [-130.9, 50, -500.6] },
  },
  {
    what: 'who kicks in time', from: FAR, hp: [8, 7], input: `${APPROACH}\n484 L1 cross\n600 triangle\n600-690 L1`, steps: 700,
    shinji: [[1, 1, 1], [430, 3, 15], [484, 13, 61], [565, 1, 1], [600, 7, 50], [673, 1, 1]],
    kaworu: [...BEFORE, [453, 1, 1], [484, 13, 60], [527, 16, 40], [600, 1, 1], [601, 3, 13], [614, 3, 15], [661, 1, 1], [692, 3, 13]],
    points: [[1, 8, 7], [526, 8, 6]],
    glows: [[1, false], [368, true], [452, false]],
    places: { 440: [-30.5, -5.3, -116.6], 486: [-24, 3.8, -85.3], 550: [-37.9, 2.6, -144.8] },
  },
  {
    what: 'the last blow', from: FAR, hp: [8, 1], input: `${APPROACH}\n484 L1 square`, steps: 550,
    shinji: [[1, 1, 1], [430, 3, 15], [484, 13, 60]],
    kaworu: [...HURT, [453, 1, 2], [484, 13, 60], [531, 17, 2]],
    points: [[1, 8, 1], [530, 8, 0]],
    glows: [[1, false], [368, true], [452, false]],
    places: { 440: [-30.5, -6.3, -116.5], 520: [-22.6, -0.2, -85.9], 550: [-37, 4.3, -136.4] },
  },
  {
    what: 'who swims away', from: [0, 0, -790, 3.14159], hp: [8, 7], seed: 12, input: '5-200 ly=1', steps: 260,
    shinji: [[1, 1, 1], [5, 3, 15], [201, 1, 1]],
    kaworu: [[1, 1, 1], [108, 3, 15], [230, 3, 13]],
    points: [[1, 8, 7]],
    glows: [[1, false], [24, true], [108, false]],
    places: { 60: [135.8, -15.2, -177.5], 150: [96, 3.6, -498.9], 250: [51.3, 15.7, -465.7] },
  },
];

for (const { what, input, steps, places, ...run } of RUNS) {
  test(`step for step as in the original: ${what}`, () => {
    const game = arrange(run);
    const { arena, shinji, kaworu } = game;
    const rows = {
      shinji: changesOf(() => [shinji.state, shinji.slot]),
      kaworu: changesOf(() => [kaworu.state, kaworu.slot]),
      points: changesOf(() => [shinji.hp, kaworu.hp]),
      glows: changesOf(() => [arena.effects.some(({ n }) => n === COMES_BACK)]),
    };
    const rules = parseInput(input);
    for (let t = 1; t <= steps; t += 1) {
      arena.pad.set(padAt(rules, t));
      step(game);
      for (const row of Object.values(rows)) row.note(t);
      places[t]?.forEach((part, i) => near(kaworu.position[i], part, 1, `step ${t}, Kaworu, ${'xyz'[i]}`));
    }
    for (const [name, { found }] of Object.entries(rows)) assert.deepEqual(found, run[name], name);
  });
}

test('the pause goes soft over the glow of the place, and does not put it out', () => {
  const drawn = [];
  let target = null;
  const renderer = {
    setRenderTarget: (to) => { target = to; },
    render: ({ material: { uniforms } }) => drawn.push({
      target, picture: uniforms.picture.value, ...(uniforms.glow && { added: uniforms.added.value, strength: uniforms.glow.value.w }),
    }),
  };
  const filters = new Filters(renderer, 640, 480);
  const glow = { x: 6.5, y: 6.5, multiple: 1, add: true, color: [1, 1, 1], alpha: 0.5 }; // 015/start line 9
  const draw = (world, pause) => {
    drawn.length = 0;
    filters.finish({ focus: world, blur: null }, { steps: 0, cover: null, pause });
    return drawn.filter(({ strength }) => strength !== undefined);
  };
  const [first, second, ...others] = draw(glow, focusOf(0.8));
  assert.equal(others.length, 0);
  assert.ok(first.picture === filters.target.texture && first.target !== null);
  assert.ok(first.added && Math.abs(first.strength - 0.502) < 0.001);
  assert.ok(second.picture === first.target.texture && second.target === null, 'the second goes over what the first has made');
  assert.ok(!second.added && Math.abs(second.strength - 0.803) < 0.001);
  assert.ok(drawn.every(({ picture }, i) => picture === (i < 2 ? first.picture : second.picture)), 'the soft copies are made of them, too');
  for (const [world, pause] of [[glow, null], [null, focusOf(0.8)], [glow, null]]) {
    const passes = draw(world, pause);
    assert.ok(passes.length === 1 && passes[0].target === null && passes[0].picture === filters.target.texture);
  }
});
