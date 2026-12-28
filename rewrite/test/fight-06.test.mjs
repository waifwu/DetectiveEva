// Fight 6, the second one against the angel that nobody sees: won or lost, the story goes on, and cutscene 203 asks
// which. The numbers of "as in the original" were measured by running the original's own code with the same places,
// dice and input.
// Run with: node --test rewrite/test/
import assert from 'node:assert/strict';
import test from 'node:test';

import { Assets } from '../engine/assets.mjs';
import { padAt, parseInput } from '../engine/battle/pad.mjs';
import { STATE } from '../engine/battle/states.mjs';
import { readData } from './assets.mjs';
import { measured, playFork, put } from './fork-player.mjs';
import { begin, SECOND, skipping, step, tell, until } from './telling.mjs';

const near = (value, wanted, by, what) => assert.ok(Math.abs(value - wanted) <= by, `${what}: ${value} is not ${wanted}`);
const nearPlace = ({ position }, wanted, by, what) => wanted.forEach((part, axis) => near(position[axis], part, by, what));

function start(options) {
  const game = begin(6, options);
  const { arena } = game;
  return { ...game, own: arena.find(101, -1), rei: arena.find(104, -1), angel: arena.find(214, -1) };
}

/** Plays `text` from step `from` on, and notes in which step something of the angel, the Evas or their effects changes. */
function watch(game, text, from, to, look) {
  const rules = parseInput(text);
  const changes = [];
  let last = JSON.stringify(look());
  for (let t = from; t <= to; t += 1) {
    game.arena.pad.set(padAt(rules, t));
    step(game);
    const now = look();
    if (JSON.stringify(now) !== last) changes.push([t, now]);
    last = JSON.stringify(now);
  }
  return changes;
}

// The story

test('three hits win it, and the story of chapter 5 goes on', () => {
  const game = tell({ scripts: { 'adv/t': '<btlstate mode_sound>\n<battle 202>' } });
  const { story, troubles } = game;
  story.start({ name: 't' });
  until(game, skipping(game, () => story.battle));
  assert.equal(story.battle.id, 6);
  until(game, () => story.battle.phase === 'fight');
  const { battle } = story;
  const angel = battle.arena.find(214, -1);
  playFork(game);
  assert.deepEqual([battle.result, battle.givenUp, story.variables.number(10), angel.hp], [1, false, 1, 0]);
  until(game, () => !story.battle, 5 * SECOND);
  assert.equal(story.script.name, 'adv/05/15');
  until(game, () => story.inCutscene, 5 * SECOND);
  assert.match(story.location, /btl\/203/);
  until(game, skipping(game, () => story.script.name === 'adv/05/15' && !story.inCutscene));
  assert.deepEqual([story.variables.number(10), story.over, troubles()], [1, null, []]);
});

test('a lost one also leads on, nobody is asked, and the cutscene shows how it ended', () => {
  for (const loser of ['own', 'rei']) {
    const game = start();
    const { story, battle, angel, troubles } = game;
    game[loser].hp = 10; // Eva 00 wins long before the angel has struck ten times
    measured(game, 9, { 18: () => put(angel, [500, 2, 300]) });
    until(game, () => { game.arena.pad.set({ cross: 1 }); return game.own.state === STATE.attack; }, SECOND);
    game.arena.pad.set({});
    until(game, () => battle.phase === 'end', 12 * SECOND);
    assert.deepEqual([game[loser].hp, battle.result, story.variables.number(10)], [0, 2, 2]);
    assert.equal(angel.mindOff, false, 'one that is away isn\'t told that it is over (0x2fe6d0)');
    const shown = [];
    until(game, () => {
      if (story.inCutscene && !story.battle) shown.push(story.location);
      return !story.battle && shown.length > SECOND;
    }, 20 * SECOND);
    assert.ok(shown.every((place) => /btl\/203/.test(place)));
    assert.deepEqual([story.script.name, story.variables.number(13), story.request, story.over, troubles()], ['btl/203/start', 2, null, null, []]);
  }
});

test('a player who has had enough gives up, and the story goes on as if it was won', () => {
  const game = start();
  const { story, battle } = game;
  story.skipFight();
  assert.deepEqual([battle.givenUp, battle.result], [true, 1]);
  until(game, () => !story.battle, 5 * SECOND);
  assert.deepEqual([story.script.name, story.variables.number(10)], ['adv/05/15', 1]);
});

/** Steps as `until` does, with time for files in between. */
async function untilLate(game, happens) {
  for (let steps = 0; !happens(); steps += 1) {
    assert.ok(steps < 60 * SECOND, `waits in vain at ${game.story.location}`);
    if (game.story.battle) game.story.battle.arena.pad.set({ circle: steps % 2 });
    step(game);
    await new Promise(setImmediate);
  }
}

test('it begins with what fight 5 left, also when the files of the Evas come late, as in the page', async () => {
  const assets = new Assets((path) => new Promise((resolve) => { setImmediate(() => resolve(readData(path))); }));
  const game = tell({ assets, scripts: { 'adv/t': '<btlstate mode_sound><battle 5>' } });
  const { story } = game;
  story.start({ name: 't' });
  await untilLate(game, () => story.battle?.phase === 'fight' && !story.battle.frozen);
  const { arena } = story.battle;
  arena.player.hp = 77;
  arena.player.setPosition([500, 2, 100]);
  arena.find(104, -1).hp = 66;
  arena.find(214, -1).hp = 1;
  await untilLate(game, skipping(game, () => story.battle?.id === 6));
  assets.forget(); // the page lets go of all files when a new scene begins
  await untilLate(game, () => story.battle.phase === 'fight');
  const [own, rei, angel] = [101, 104, 214].map((n) => story.battle.arena.find(n, -1));
  assert.deepEqual([own.hp, rei.hp, angel.hp], [77, 66, 3]);
  nearPlace(own, [500, 2, 100], 0.1, 'where she stood');
});

// As in the original

test('as in the original: the knee makes it solid, Eva 00 strikes it, it strikes back at everybody and is gone', () => {
  const game = start();
  const { arena, own, rei, angel } = game;
  measured(game, 9, { 18: () => put(angel, [500, 2, 300]) });
  const look = () => ({ own: [own.slot, own.hp], angel: [angel.slot, angel.hp], away: angel.away });
  const changes = watch(game, '20 cross', 20, 640, look);
  assert.deepEqual(changes, [
    [20, { own: [61, 100], angel: [10, 3], away: true }],
    [109, { own: [61, 100], angel: [62, 3], away: true }],
    [110, { own: [61, 100], angel: [62, 3], away: false }],
    [112, { own: [1, 100], angel: [62, 3], away: false }],
    [267, { own: [1, 100], angel: [1, 3], away: false }],
    [298, { own: [1, 100], angel: [1, 2], away: false }],
    [299, { own: [1, 100], angel: [40, 2], away: false }],
    [357, { own: [1, 100], angel: [1, 2], away: false }],
    [358, { own: [1, 100], angel: [60, 2], away: false }],
    [422, { own: [1, 90], angel: [60, 2], away: false }],
    [423, { own: [42, 90], angel: [60, 2], away: false }],
    [466, { own: [42, 90], angel: [1, 2], away: false }],
    [467, { own: [42, 90], angel: [63, 2], away: false }],
    [468, { own: [42, 90], angel: [63, 2], away: true }],
    [478, { own: [43, 90], angel: [63, 2], away: true }],
    [625, { own: [43, 90], angel: [1, 2], away: true }],
    [627, { own: [43, 90], angel: [10, 2], away: true }],
  ]);
  assert.equal(rei.hp, 90);
  nearPlace(own, [237.7, 2, -1.9], 0.5, 'the player');
  nearPlace(angel, [894.6, 2, 3151.2], 0.5, 'another point of its way');
  assert.ok(!arena.effects.some(({ n }) => n === 413));
});

test('as in the original: a building carries the wave to it, and the answer stands where it was', () => {
  const game = start();
  const { arena, angel } = game;
  measured(game, 7, { 10: () => put(angel, [2513, 2, -748]) });
  const seen = new Map();
  const changes = watch(game, '20 square', 20, 420, () => {
    for (const one of arena.effects) if (one.n !== 402) seen.set(one.n, one);
    return arena.effects.map(({ n }) => n).filter((n) => n !== 402);
  });
  assert.deepEqual(changes, [[65, [403]], [249, [403, 415]], [347, [415]], [417, []]]);
  nearPlace(seen.get(403), [228.5, 91.8, -101.2], 0.5, 'the wave, on the wall');
  nearPlace(seen.get(415), [2757.8, 197, -1289.6], 0.5, 'the answer');
  assert.deepEqual([angel.away, angel.hp], [true, 3]);
});

test('as in the original: who is too far for its blow is thrown over by its beam, without losing points', () => {
  const game = start();
  const { arena, own, rei, angel } = game;
  measured(game, 5, {
    1: () => { rei.mindOff = true; put(rei, [-2000, 2, 1800]); },
    18: () => put(angel, [500, 2, 100]),
  });
  const changes = watch(game, '20 cross', 20, 830, () => ({ own: own.slot, angel: angel.slot, beam: arena.effects.some(({ n }) => n === 411) }));
  assert.deepEqual(changes.map(([t, { own: slot, angel: its, beam }]) => [t, slot, its, beam]), [
    [20, 61, 10, false], [112, 1, 10, false], [164, 1, 62, false], [322, 1, 1, false], [558, 1, 61, false],
    [565, 1, 61, true], [747, 41, 61, true], [807, 41, 61, false], [816, 41, 1, false], [817, 41, 63, false], [821, 1, 63, false],
  ]);
  nearPlace(own, [-388.9, 2, -220.7], 0.5, 'where it has thrown him');
  assert.equal(own.hp, 100);
});
