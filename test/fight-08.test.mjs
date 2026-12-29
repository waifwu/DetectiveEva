// Fight 8, a wrong turn of chapter 6: the player breaks a scorer's desk, and Eva 02 helps. The numbers of "as in the
// original" were measured by running the original's own code with the same places, dice and input.
// Run with: node --test test/
import assert from 'node:assert/strict';
import test from 'node:test';

import { Assets } from '../engine/assets.mjs';
import { READY } from '../engine/battle/fight.mjs';
import { STATE } from '../engine/battle/states.mjs';
import { aimOf } from '../web/windows/hud/glosses.mjs';
import { DEVICES } from '../web/windows/hud/names.mjs';
import { readData } from './assets.mjs';
import { beginAt, changesOf } from './begin-at.mjs';
import { readScript } from './files.mjs';
import { begin, SECOND, skipping, step, tell, until } from './telling.mjs';

const FIRST = 208; // the stages of the desk
const LAST = 212;
const PIECES = 420; // the effect
const MOST_PIECES = 4;
const CHANGE = 60; // steps

const near = (value, wanted, by, what) => assert.ok(Math.abs(value - wanted) <= by, `${what}: ${value} is not ${wanted}`);

/** `desk` is the one that has to be broken. */
const cast = (arena) => {
  const desks = arena.fighters.filter(({ n }) => n >= FIRST && n <= LAST);
  return { own: arena.find(101, -1), asuka: arena.find(102, -1), desks, desk: desks.at(-1) };
};

function start(options) {
  const game = begin(8, options);
  return { ...game, ...cast(game.arena) };
}

/** Eva 01 stands before the desk and strikes whenever he can, until the fight is decided. */
function play(game) {
  const { battle } = game.story;
  const { own } = cast(battle.arena);
  own.setPosition([1555, 50, 200]);
  own.setTurn([0, 1, 0, 0]);
  let t = 0;
  return until(game, () => {
    battle.arena.pad.set(t % 14 < 3 ? { square: 1 } : {});
    t += 1;
    return battle.phase === 'end';
  });
}

/** The end of the chapter, and with it of the story. */
function badEnding(game) {
  const { story, troubles } = game;
  until(game, () => !story.battle, 2 * SECOND);
  until(game, () => /06\/04/.test(story.location), SECOND);
  until(game, skipping(game, () => story.over), 200 * SECOND);
  assert.deepEqual([story.over, troubles()], ['gameover', []]);
}

// The story

test('who wants to break the desk gets to, and it ends badly', () => {
  const script = readScript('adv/06/03');
  const game = tell({ scripts: { 'adv/t': `n[0]=1\n${script.slice(script.lastIndexOf('if n[0]==1{'))}` } });
  const { story } = game;
  assert.ok(READY.has(8));
  story.start({ name: 't' });
  until(game, skipping(game, () => story.battle));
  assert.deepEqual([story.battle.id, story.variables.number(11), story.variables.number(10)], [8, 8, 0]);
  until(game, () => story.battle.phase === 'fight');
  const { battle } = story;
  const { own, asuka, desks, desk } = cast(battle.arena);
  assert.deepEqual([own, asuka].map(({ hp, mind }) => [hp, mind.constructor.name]), [[100, 'PlayerMind'], [100, 'ComradeMind']]);
  assert.deepEqual(desks.map((one) => [one.n, one.id, one.hp, own.isFriend(one)]), [0, 1, 2, 3, 4].map((id) => [FIRST, id, 6, id < 4]));
  const steps = play(game);
  assert.ok(steps > 15 * SECOND && steps < 40 * SECOND, `${steps} steps`);
  assert.deepEqual([battle.result, battle.givenUp, story.variables.number(10)], [1, false, 1]);
  assert.deepEqual([desk.n, desk.hp, own.hp, desks.filter(({ n }) => n === FIRST).length], [LAST, 0, 100, 4]);
  badEnding(game);
});

test('Eva 02 does it alone if she has to', () => {
  const game = start();
  const { battle, own, asuka, desk } = game;
  const stages = changesOf(() => [desk.n]);
  let t = 0;
  until(game, () => {
    stages.note(t);
    t += 1;
    return battle.phase === 'end';
  });
  assert.deepEqual(stages.found.map(([, n]) => n), [208, 209, 210, 211, 212]);
  assert.ok(t > 90 * SECOND && t < 130 * SECOND, `${t} steps`);
  assert.deepEqual([battle.result, own.hp, asuka.hp], [1, 100, 100]);
});

test('only her blows can hurt him, and with none of his points left it ends just as badly', () => {
  const game = start();
  const { story, battle, own, asuka, desk } = game;
  own.setPosition([1480, 50, 355]);
  own.hp = 3;
  const points = changesOf(() => [own.hp]);
  let t = 0;
  until(game, () => {
    points.note(t);
    t += 1;
    return battle.phase === 'end';
  });
  assert.deepEqual(points.found.map(([, hp]) => hp), [3, 2, 1, 0]);
  assert.ok(t > 10 * SECOND, `${t} steps for three blows`);
  assert.deepEqual([battle.result, story.variables.number(10), asuka.hp, desk.death], [2, 2, 100, null]);
  badEnding(game);
});

test('giving up counts as a win, and ends badly too', () => {
  const game = start();
  const { story, battle } = game;
  story.skipFight();
  assert.deepEqual([battle.givenUp, battle.result, story.variables.number(10)], [true, 1, 1]);
  badEnding(game);
});

test('files that come late: the next stage and the pieces are asked for before the first blow', async () => {
  const asked = new Set();
  const late = new Set(); // these come only when the test says so
  const waiting = [];
  const game = tell({
    scripts: { 'adv/t': '<battle 8>' },
    assets: new Assets((path) => new Promise((resolve) => {
      asked.add(path);
      const send = () => resolve(readData(path));
      if (/chr\/210\//.test(path)) waiting.push(send);
      else setImmediate(send);
      if (waiting.length) late.add(path);
    })),
  });
  const { story } = game;
  const wait = async (happens, most) => {
    for (let steps = 0; !happens(); steps += 1) {
      assert.ok(steps < most, `waits in vain at ${story.location}`);
      step(game);
      await new Promise(setImmediate);
    }
  };
  story.start({ name: 't' });
  await wait(() => story.battle?.phase === 'fight', 30 * SECOND);
  for (const file of [/chr\/209\//, /chr\/420\//, /chr\/421\//]) assert.ok([...asked].some((path) => file.test(path)), `${file} is there in time`);
  const { own, asuka, desk } = cast(story.battle.arena);
  for (const one of [own, asuka]) one.mindOff = true;
  desk.hp = 0;
  desk.die();
  await wait(() => desk.n === FIRST + 1, 5 * SECOND);
  desk.hp = 0;
  desk.die();
  for (let i = 0; i < 10 * SECOND; i += 1) {
    step(game);
    await new Promise(setImmediate);
  }
  assert.deepEqual([desk.n, desk.state, desk.death], [FIRST + 1, STATE.dying, null], 'it lies in pieces until the next one can be shown');
  for (const send of waiting.splice(0)) send();
  await wait(() => desk.n === FIRST + 2, 5 * SECOND);
  assert.deepEqual([desk.hp, desk.state], [6, STATE.idle]);
});

// The desk

/** A desk and somebody who strikes it once in each call. */
function strikeAt({ own, asuka }, desk) {
  for (const one of [own, asuka]) one.mindOff = true;
  return () => {
    desk.hitMemory = [];
    return desk.takeHit(own, 0);
  };
}

test('all desks with one number share their points, but only the one that is struck breaks', () => {
  const game = start();
  const { desks, desk } = game;
  const strike = strikeAt(game, desk);
  const [other] = desks;
  while (desk.hp > 0) strike();
  step(game);
  step(game);
  assert.deepEqual([desk.state, other.state, other.hp], [STATE.dying, STATE.idle, 0]);
  strikeAt(game, other)();
  step(game);
  step(game);
  assert.equal(other.state, STATE.dying, 'until the first has changed there are no points for the others');
  until(game, () => desk.n === FIRST + 1, 5 * SECOND);
  assert.deepEqual([desk.hp, desk.death, desks[1].n, desks[1].hp], [6, null, FIRST, 0]);
});

test('a broken stage fades away over the next one', () => {
  const game = start();
  const { arena, desk } = game;
  const strike = strikeAt(game, desk);
  while (desk.hp > 0) strike();
  const next = () => arena.characters.find(({ n, type }) => n === FIRST + 1 && type === 1);
  until(game, next, 5 * SECOND);
  assert.deepEqual(next().position, desk.position);
  const { model } = desk;
  let faded = null;
  let steps = 0;
  until(game, () => {
    if (desk.vanished) {
      const { alpha } = desk.ghosts;
      assert.ok(faded === null || alpha < faded);
      faded = alpha;
    }
    steps += 1;
    return desk.n === FIRST + 1;
  }, 2 * CHANGE);
  near(steps, CHANGE, 2, 'steps');
  assert.ok(faded < 0.05);
  assert.deepEqual([desk.model === model, desk.vanished, desk.ghosts], [false, false, null]);
  step(game);
  step(game);
  assert.equal(next(), undefined);
});

test('pieces lie around, but never more than four', () => {
  const game = start();
  const { arena, desk } = game;
  const strike = strikeAt(game, desk);
  const lying = () => arena.effects.filter(({ n }) => n === PIECES);
  for (let i = 1; i <= 5; i += 1) {
    strike();
    step(game);
    step(game);
    assert.equal(lying().length, Math.min(i, MOST_PIECES));
  }
  const [oldest, ...others] = lying();
  until(game, () => oldest.ghosts?.alpha < 0.5, 2 * SECOND);
  assert.deepEqual(others.map(({ vanished }) => vanished), [false, false, false], 'only the oldest one fades');
});

test('there is help in English', () => {
  for (const device of DEVICES) assert.match(aimOf(8, device), /desk/);
});

// As in the original

const RUNS = [
  {
    what: 'he breaks all of it by himself', steps: 1300, idle: [102],
    input: Array.from({ length: 100 }, (_, i) => `${20 + 14 * i}-${22 + 14 * i} square`).join('\n'),
    places: { 101: [1555, 50, 200, Math.PI] },
    desk: [[1, 208, 1, 1], [54, 208, 16, 40], [89, 208, 1, 1], [123, 208, 17, 45], [271, 209, 1, 1], [290, 209, 16, 40], [325, 209, 1, 1],
      [332, 209, 16, 40], [360, 209, 17, 45], [503, 210, 1, 1], [541, 210, 16, 40], [576, 210, 1, 1], [611, 210, 17, 45], [754, 211, 1, 1],
      [806, 211, 16, 40], [844, 211, 1, 1], [862, 211, 16, 40], [900, 211, 1, 1], [923, 211, 17, 45], [1076, 212, 1, 1], [1079, 212, 17, 45]],
    deskPoints: [[1, 6], [53, 4], [81, 2], [122, 0], [271, 6], [289, 4], [331, 2], [359, 0], [503, 6], [540, 4], [567, 2], [610, 0],
      [754, 6], [805, 4], [861, 2], [922, 0], [1076, 1], [1078, 0]],
    ownPoints: [[1, 100]],
    at: { 101: { 200: [1555, 214], 600: [1555, 239.7], 1000: [1555.9, 242.5] } },
  },
  {
    what: 'he stands in her way', steps: 1700, anew: [102], input: '',
    places: { 101: [1480, 50, 355, 1.57] },
    desk: [[1, 208, 1, 1], [260, 208, 16, 40], [295, 208, 1, 1], [508, 208, 16, 40], [543, 208, 1, 1], [770, 208, 16, 40], [805, 208, 1, 1],
      [1042, 208, 16, 40], [1077, 208, 1, 1], [1274, 208, 16, 40], [1309, 208, 1, 1], [1517, 208, 17, 45], [1665, 209, 1, 1]],
    deskPoints: [[1, 6], [259, 5], [507, 4], [769, 3], [1041, 2], [1273, 1], [1516, 0], [1665, 6]],
    ownPoints: [[1, 100], [254, 99], [502, 98], [764, 97], [1036, 96], [1271, 95], [1514, 94]],
    at: { 101: { 300: [1426.4, 434.4], 900: [1427.9, 437.3], 1500: [1429.4, 439.7] }, 102: { 300: [1420, 314.6], 900: [1420, 317.5], 1500: [1420, 319.1] } },
  },
];

for (const { what, input, steps, at, desk: stages, deskPoints, ownPoints, ...run } of RUNS) {
  test(`step for step as in the original: ${what}`, () => {
    const game = beginAt(8, run);
    const { own, asuka, desk } = cast(game.arena);
    const rows = [changesOf(() => [desk.n, desk.state, desk.slot]), changesOf(() => [desk.hp]), changesOf(() => [own.hp])];
    game.run(input, steps, (t) => {
      for (const row of rows) row.note(t);
      for (const one of [own, asuka]) {
        at[one.n]?.[t]?.forEach((part, i) => near(one.position[2 * i], part, 2, `step ${t}, ${one.n}, ${'xz'[i]}`));
      }
    });
    assert.deepEqual(rows.map(({ found }) => found), [stages, deskPoints, ownPoints]);
  });
}

test('the third blow at her in a row is one too many', () => {
  const game = beginAt(8, { places: { 101: [1420, 50, 230, Math.PI] }, anew: [102] });
  const input = Array.from({ length: 50 }, (_, i) => `${200 + 14 * i}-${202 + 14 * i} square`).join('\n');
  const complaints = [];
  const { battle, arena } = game;
  const { say } = battle;
  let now = 0;
  battle.say = (request) => {
    complaints.push([now + 1, request.voice]);
    return say.call(battle, request);
  };
  game.run(input, 640, (t) => { now = t; });
  assert.deepEqual(complaints, [[303, 153], [401, 152], [513, 153], [611, 153]]);
  assert.equal(arena.find(102, -1).hp, 100);
});

test('who knocks her down sees her get up again by herself', () => {
  const game = beginAt(8, { places: { 101: [1420, 50, 230, Math.PI] }, anew: [102] });
  const asuka = game.arena.find(102, -1);
  game.arena.player.setSync(1, true); // enough for a series of blows to throw her down
  const states = changesOf(() => [asuka.state]);
  game.run(Array.from({ length: 14 }, (_, i) => `${200 + 14 * i}-${202 + 14 * i} square`).join('\n'), 700, (t) => states.note(t));
  const order = states.found.map(([, state]) => state);
  const fell = order.indexOf(STATE.down);
  assert.ok(fell > 0, 'she lies on the ground');
  assert.deepEqual(order.slice(fell, fell + 3), [STATE.down, STATE.getUp, STATE.idle]);
});
