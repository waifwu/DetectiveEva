// Fight 3, a wrong turn of chapter 5: Eva 01 breaks a grand piano, and stamps on it. The numbers of "as in the original"
// were measured by running the original's own code with the same places, dice and input.
// Run with: node --test rewrite/test/
import assert from 'node:assert/strict';
import test from 'node:test';

import { Assets } from '../engine/assets.mjs';
import { READY } from '../engine/battle/fight.mjs';
import { padAt, parseInput } from '../engine/battle/pad.mjs';
import { STATE } from '../engine/battle/states.mjs';
import { turnOfYaw } from '../engine/battle/turns.mjs';
import { aimOf, captionOf, controlsOf } from '../web/windows/hud/glosses.mjs';
import { DEVICES } from '../web/windows/hud/names.mjs';
import { readData } from './assets.mjs';
import { changesOf } from './begin-at.mjs';
import { readScript } from './files.mjs';
import { PianistPlayer } from './pianist-player.mjs';
import { begin, SECOND, skipping, step, tell, until } from './telling.mjs';

const FIRST = 202; // the stages of the piano
const LAST = 207;
const DESK = 304;
const STAMP = 69; // a clip
const PIECE = 405; // what a heavy blow breaks off
const STEP = 1004; // sounds: her foot, the blow and the piece, which sounds like all strings at once
const BLOW = 1015;
const CRASH = 1026;
const BESIDE = [-215, 2, -330, Math.PI / 2]; // she faces it

const near = (value, wanted, by, what) => assert.ok(Math.abs(value - wanted) <= by, `${what}: ${value} is not ${wanted}`);
const cast = (arena) => ({ eva: arena.player, piano: arena.fighters.find(({ type }) => type === 6) });

/** `stage`: the piano has already come that far. `place`: `[x, y, z, yaw]`. */
function start({ stage = FIRST, place = null, sync = null } = {}) {
  const game = begin(3);
  const all = { ...game, ...cast(game.arena) };
  const { eva, piano } = all;
  while (piano.n < stage) {
    const next = piano.n + 1;
    piano.die();
    until(game, () => piano.n === next && piano.state === STATE.idle, 5 * SECOND);
  }
  if (place) {
    eva.setPosition(place.slice(0, 3));
    eva.setTurn(turnOfYaw(place[3]));
  }
  if (sync) eva.setSync(sync, true);
  return all;
}

/** Lets a player have the controller until the fight is decided, and says how many steps it took. */
function play(game, options) {
  const { battle } = game.story;
  const player = new PianistPlayer(battle.arena, options);
  return until(game, () => {
    if (battle.phase === 'fight') battle.arena.pad.set(player.next());
    return battle.phase === 'end';
  });
}

/** Lines like those of `parseInput`, for so many steps. */
function press(game, input, steps, see = () => {}) {
  const rules = parseInput(input);
  for (let t = 1; t <= steps; t += 1) {
    game.arena.pad.set(padAt(rules, t));
    step(game);
    see(t);
  }
}

/** The end of the chapter, and with it of the story. */
function badEnding(game) {
  const { story, troubles } = game;
  until(game, () => !story.battle, 2 * SECOND);
  until(game, () => /05\/10end/.test(story.location), SECOND);
  until(game, skipping(game, () => story.over), 200 * SECOND);
  assert.deepEqual([story.over, troubles()], ['gameover', []]);
}

// The story

test('who wants to break the piano gets to, and it ends badly', () => {
  const script = readScript('adv/05/10');
  const game = tell({ scripts: { 'adv/t': script.slice(script.lastIndexOf('<fade>', script.indexOf('<battle 206>'))) } });
  const { story } = game;
  assert.ok(READY.has(3));
  story.start({ name: 't' });
  until(game, skipping(game, () => story.battle?.id === 3));
  assert.deepEqual([story.variables.number(11), story.variables.number(10)], [3, 0]);
  until(game, () => story.battle.phase === 'fight');
  const { battle } = story;
  const { arena } = battle;
  const { eva, piano } = cast(arena);
  assert.deepEqual([eva.hp, eva.mind.constructor.name, eva.variant, eva.mindOff], [100, 'PianistMind', 'vspiano', false]);
  assert.deepEqual([piano.n, piano.hp, piano.constructor.name, piano.mind.constructor.name], [FIRST, 1, 'Piano', 'QueueMind']);
  assert.equal(arena.objects.filter(({ n }) => n === DESK).length, 18);
  const steps = play(game);
  assert.ok(steps > 20 * SECOND && steps < 60 * SECOND, `${steps} steps`);
  assert.deepEqual([battle.result, battle.givenUp, story.variables.number(10)], [1, false, 1]);
  assert.deepEqual([piano.n, piano.hp, eva.hp], [LAST, 0, 100]);
  badEnding(game);
});

test('nothing there can hurt her, and if she did fall it would end just as badly', () => {
  const game = start({ place: [-300, 2, 340, Math.PI] });
  const { story, battle, arena, eva } = game;
  let flies = 0;
  // she throws a desk against the wall. It never meets who has thrown it, and at the wall the throw is over
  press(game, '10-300 L2\n60-140 ly=1\n200-202 square', 420, () => {
    const desk = arena.objects.find((one) => one.flies);
    if (!desk) return;
    flies += 1;
    desk.hitOther(eva);
    assert.equal(desk.thrower, eva);
  });
  assert.ok(flies > 10, `${flies} steps`);
  assert.deepEqual([eva.hp, eva.state, battle.phase], [100, STATE.idle, 'fight']);
  eva.loseHp(100);
  until(game, () => battle.phase === 'end', 10 * SECOND);
  assert.deepEqual([battle.result, story.variables.number(10)], [2, 2]);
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
  const game = tell({
    scripts: { 'adv/t': '<battle 3>' },
    assets: new Assets((path) => new Promise((resolve) => {
      asked.add(path);
      setImmediate(() => resolve(readData(path)));
    })),
  });
  const { story } = game;
  story.start({ name: 't' });
  for (let steps = 0; story.battle?.phase !== 'fight'; steps += 1) {
    assert.ok(steps < 40 * SECOND, `waits in vain at ${story.location}`);
    step(game);
    await new Promise(setImmediate);
  }
  const before = [...asked];
  for (const file of [/chr\/203\//, /chr\/404\//, /chr\/405\//, /chr\/432\//]) assert.ok(before.some((path) => file.test(path)), `${file} is there in time`);
  const { battle } = story;
  const player = new PianistPlayer(battle.arena);
  for (let steps = 0; battle.phase === 'fight'; steps += 1) {
    assert.ok(steps < 60 * SECOND, 'it takes for ever');
    battle.arena.pad.set(player.next());
    step(game);
    await new Promise(setImmediate);
  }
  assert.equal(story.variables.number(10), 1);
});

// The piano

test('only three of its stages carry her, and there the button of the jump stamps', () => {
  for (let stage = FIRST; stage <= LAST; stage += 1) {
    const game = start({ stage, place: [-360, 240, -330, 0.5] });
    const { eva, piano } = game;
    press(game, '', 90);
    const carries = [203, 205, 206].includes(stage);
    assert.equal(eva.standsOn, carries ? piano : null, `stage ${stage}`);
    press(game, '1-2 triangle', 20);
    assert.deepEqual([eva.state, eva.slot === STAMP], carries ? [STATE.attack, true] : [STATE.jump, false], `stage ${stage}`);
  }
});

test('a light press still jumps, and so does every press on a desk', () => {
  const game = start({ stage: 205, place: [-360, 64, -330, 0.5] });
  const { arena, eva } = game;
  press(game, '1-2 triangle=0.3', 10);
  assert.equal(eva.state, STATE.jump);
  until(game, () => eva.state === STATE.idle);
  press(game, '1-2 triangle=0.301', 10);
  assert.deepEqual([eva.state, eva.slot], [STATE.attack, STAMP]);
  until(game, () => eva.state === STATE.idle);
  const [desk] = arena.objects;
  eva.setPosition([desk.position[0], 140, desk.position[2]]);
  press(game, '', 60);
  assert.equal(eva.standsOn, desk);
  press(game, '1-2 triangle', 10);
  assert.equal(eva.state, STATE.jump);
});

test('a stamp has three sounds: her foot, the blow, and the strings in the piece that breaks off', () => {
  const game = start({ stage: 205, place: [-360, 64, -330, 0.5] });
  const { arena, piano } = game;
  const heard = [];
  const { audio } = arena;
  const { effect } = audio;
  audio.effect = function note(what) {
    heard.push([what.n, Math.round(what.volume * 100) / 100]);
    return effect?.call(this, what);
  };
  press(game, '10-11 triangle', 80);
  assert.deepEqual(heard, [[STEP, 0.4], [BLOW, 1], [CRASH, 1]]);
  assert.equal(piano.hp, 4);
  assert.equal(arena.effects.filter(({ n }) => n === PIECE).length, 1);
});

test('once it is low her fists go over it, and only kicks reach what is left in the end', () => {
  for (const [stage, button, hits] of [[204, 'square', true], [205, 'square', false], [205, 'cross', true], [LAST, 'square', false], [LAST, 'cross', true]]) {
    const game = start({ stage, place: BESIDE });
    const { piano } = game;
    const { hp } = piano;
    press(game, `20-21 ${button}`, 80);
    assert.equal(piano.hp < hp, hits, `${button} at stage ${stage}`);
  }
});

test('a desk that she throws at it counts as a blow', () => {
  const game = start({ place: [-330, 2, 312, 0] });
  const { arena, piano } = game;
  press(game, '10-400 L2\n100-102 square', 200);
  assert.deepEqual([piano.hp, piano.slot, arena.objects.filter(({ n }) => n === DESK).length], [0, 45, 17]);
});

test('the help says what nobody in the fight says', () => {
  assert.match(captionOf(3), /Break the piano.*J punch.*K kick.*I again to stamp/);
  for (const device of DEVICES) {
    assert.match(aimOf(3, device), /piano.*jump onto it.*stamp/);
    assert.match(captionOf(3, device), /piano.*stamp/);
  }
  assert.ok(controlsOf(3).some(({ control, does }) => control === 'I' && /stamp/.test(does)));
});

// As in the original

/** With the sync rate as it is there, and all chance from the seed. */
function arranged({ seed, ...options }) {
  const game = start(options);
  const { arena, eva } = game;
  eva.setSync(options.sync ?? eva.sync, true);
  eva.forceIdle();
  arena.dice.seed(seed);
  return game;
}

test('step for step as in the original: the whole fight', () => {
  // the step, the stage and its points
  const STAGES = [[1, 202, 1], [155, 202, 0], [308, 203, 6], [345, 203, 4], [404, 203, 2], [464, 203, 0], [618, 204, 6], [619, 204, 4],
    [667, 204, 2], [714, 204, 0], [848, 205, 10], [858, 205, 8], [1052, 205, 2], [1171, 205, 0], [1305, 206, 10], [1435, 206, 4],
    [1567, 206, 0], [1668, 207, 1], [1808, 207, 0]];
  const PLACES = { 40: [429, 2, -598.2], 120: [-223.3, 2, -385], 440: [-275.9, 2, -436], 880: [-291.2, 2, -432.5], 920: [-334.6, 95.8, -359.5],
    960: [-388.8, 64, -286.6], 1400: [-388.8, 54, -286.6], 1680: [-423.1, 32.8, -184.2], 1720: [-430.3, 2, -162.9], 1840: [-476.1, 2, -220.3] };
  const game = arranged({ seed: 1 });
  const { arena, eva, piano, battle } = game;
  const player = new PianistPlayer(arena);
  const stages = changesOf(() => [piano.n, piano.hp]);
  for (let t = 1; battle.phase === 'fight'; t += 1) {
    assert.ok(t < 2500, 'it takes longer');
    arena.pad.set(player.next());
    step(game);
    stages.note(t);
    PLACES[t]?.forEach((part, i) => near(eva.position[i], part, 3, `step ${t}, ${'xyz'[i]}`));
  }
  assert.deepEqual(stages.found.map(([, ...rest]) => rest), STAGES.map(([, ...rest]) => rest));
  STAGES.forEach(([t], i) => near(stages.found[i][0], t, 1, `stage ${STAGES[i].slice(1)}`));
});

const RUNS = [
  {
    what: 'a light press and a firm one on the piano', seed: 5, stage: 205, place: [-360, 64, -330, 0.5], steps: 420,
    input: '20-21 triangle=0.3\n200-201 triangle=0.301',
    rows: [[1, 1, 1, 205, 205, 10], [20, 7, 50, 205, 205, 10], [134, 1, 1, 205, 205, 10], [200, 13, 69, 205, 205, 10],
      [263, 13, 69, 205, 205, 4], [319, 1, 1, 205, 205, 4]],
    heights: { 80: 93.5, 120: 64, 400: 64 },
  },
  {
    what: 'fists and kicks', seed: 5, stage: 204, place: BESIDE, steps: 420,
    input: '20-21 square\n90-91 cross\n160-161 square\n230-231 cross',
    rows: [[1, 1, 1, 0, 204, 6], [20, 13, 60, 0, 204, 6], [56, 13, 60, 0, 204, 4], [67, 1, 1, 0, 204, 4], [90, 13, 61, 0, 204, 4],
      [125, 13, 61, 0, 204, 2], [140, 1, 1, 0, 204, 2], [160, 13, 60, 0, 204, 2], [196, 13, 60, 0, 204, 0], [206, 1, 1, 0, 204, 0],
      [230, 13, 61, 0, 204, 0], [279, 1, 1, 0, 204, 0], [330, 1, 1, 0, 205, 10]],
    heights: { 400: 2 },
  },
];

for (const { what, input, steps, rows, heights, ...run } of RUNS) {
  test(`step for step as in the original: ${what}`, () => {
    const game = arranged(run);
    const { eva, piano } = game;
    const seen = changesOf(() => [eva.state, eva.slot, eva.standsOn?.n ?? 0, piano.n, piano.hp]);
    press(game, input, steps, (t) => {
      seen.note(t);
      if (heights[t]) near(eva.position[1], heights[t], 0.5, `step ${t}, height`);
    });
    assert.deepEqual(seen.found, rows);
  });
}
