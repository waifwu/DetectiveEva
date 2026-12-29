// Fight 11, the last part of the bowling: Eva 01 takes the Positron Hammer and throws it at the ten pins. All ten have
// to fall with two throws. Then the story goes on in chapter 6.
// The numbers of "as in the original" were measured by running the original's own code with the same places, dice and
// input: which pin falls in which step, and where the hammer lies in the end.
// Run with: node --test test/
import assert from 'node:assert/strict';
import test from 'node:test';

import { Assets } from '../engine/assets.mjs';
import { READY } from '../engine/battle/fight.mjs';
import { turnOfYaw } from '../engine/battle/turns.mjs';
import { readData } from './assets.mjs';
import { BowlingPlayer } from './bowling-player.mjs';
import { bowlAt, fallsOf, lane, throwing } from './bowling-scene.mjs';
import { stickAlong } from './fight-player.mjs';
import { begin, SECOND, skipping, step, tell, until } from './telling.mjs';

const HAMMER = 302;
const DUST = 436;
const LIMIT = 11000; // cmn[0x1d8]
const LAST_WORDS = 'ask2001067';
const JINGLE_LOST = 26;
const WINNING = 2; // a seed with which the player of these tests needs no luck

const distance = (one, other) => Math.hypot(...one.map((part, i) => part - other[i]));
const near = (place, wanted, by) => assert.ok(distance(place, wanted) <= by, `${place} is not ${wanted}`);

/** Lets a player have the controller until the fight is decided, and says how many steps it took and how many throws. */
function play(game) {
  const { battle } = game.story;
  const player = new BowlingPlayer(battle.arena);
  let throws = 0;
  let isFlying = false;
  const steps = until(game, () => {
    const { ballInFlight } = battle.bowling;
    if (ballInFlight && !isFlying) throws += 1;
    isFlying = ballInFlight;
    if (battle.phase === 'fight') battle.arena.pad.set(player.next());
    return battle.phase === 'end';
  });
  return { steps, throws };
}

test('all three parts in a row, with one way for the pins and one lot of points, and then chapter 6 goes on', () => {
  const game = tell({ seed: WINNING, scripts: { 'adv/t': '<btlstate mode_bowling>\n<battle 309>' } }); // the end of 06/06
  const { story, troubles } = game;
  assert.ok([10, 21, 11].every((id) => READY.has(id)));
  story.start({ name: 't' });
  let last = { way: 0, hp: 100 };
  for (const id of [10, 21, 11]) {
    until(game, skipping(game, () => story.battle?.id === id && story.battle.phase === 'fight'));
    const { battle } = story;
    const { bowling, arena } = battle;
    assert.deepEqual([arena.player.hp, bowling.way >= last.way, story.variables.number(10)], [last.hp, true, 0]);
    const { throws } = play(game);
    assert.deepEqual([battle.result, battle.givenUp, story.variables.number(10)], [1, false, 1]);
    if (id === 11) assert.ok(throws >= 1 && bowling.pins.every(({ down }) => down));
    last = { way: bowling.way, hp: arena.player.hp };
  }
  until(game, () => !story.battle, 5 * SECOND);
  until(game, () => /06\/07/.test(story.location), SECOND);
  assert.deepEqual([story.over, troubles()], [null, []]);
});

test('when the pins have come too far it is lost, and she says so with other words than before', () => {
  const game = begin(11);
  const { story, audio, battle, troubles } = game;
  battle.bowling.setWay(LIMIT - 5);
  until(game, () => battle.phase === 'end', SECOND);
  assert.deepEqual([battle.result, story.variables.number(10)], [2, 2]);
  audio.heard = [];
  until(game, () => story.request, 10 * SECOND);
  assert.deepEqual(audio.heard, [LAST_WORDS, JINGLE_LOST]);
  assert.deepEqual([story.request.type, story.request.id], ['continue', 10]);
  story.answer(true);
  until(game, () => story.battle.phase === 'fight');
  assert.deepEqual([story.battle.id, story.battle.arena.player.hp, story.variables.number(10), troubles()], [10, 100, 0, []]);
});

test('a player who has had enough gives up, and the story goes on as if it was won', () => {
  const game = begin(11);
  const { story, battle } = game;
  story.skipFight();
  assert.deepEqual([battle.givenUp, battle.result], [true, 1]);
  until(game, () => !story.battle, 5 * SECOND);
  until(game, () => /06\/07/.test(story.location), SECOND);
});

test('files that come late, as in the page, hold up the start and nothing else', async () => {
  const late = (path) => new Promise((resolve) => { setImmediate(() => resolve(readData(path))); });
  const game = tell({ scripts: { 'adv/t': '<battle 11>' }, assets: new Assets(late) });
  const { story } = game;
  story.start({ name: 't' });
  for (let steps = 0; story.battle?.phase !== 'fight'; steps += 1) {
    assert.ok(steps < 20 * SECOND, `waits in vain at ${story.location}`);
    step(game);
    await new Promise(setImmediate);
  }
  const { arena, bowling } = story.battle;
  assert.deepEqual([bowling.ball, bowling.ball.loading, bowling.pins.length], [arena.find(HAMMER, -1), false, 10]);
  const player = new BowlingPlayer(arena);
  until(game, () => { arena.pad.set(player.next()); return bowling.ballInFlight; }, 60 * SECOND);
});

// Throws. Each is one from the hammer at her feet: `from` where she stands, `to` where she looks.
const THROWS = {
  'down the street behind the station': {
    way: 800, seed: 1, from: [-1796, -1716], to: [-1393, -3064],
    falls: [[0, 273], [1, 277], [2, 278], [5, 283], [4, 285], [7, 290], [3, 293]], end: [-1278.491, 3, -2710.41],
  },
  'after them, from behind': {
    way: 2200, seed: 3, from: [-1389, -3201], to: [-1740, -1842],
    falls: [[7, 285], [6, 286], [3, 288], [8, 288], [9, 290], [4, 291], [5, 295], [2, 298]], end: [-1272.994, 3, -3016.462],
  },
  'after them, turned a little to the right': {
    way: 2200, seed: 43, from: [-1389, -3201], to: [-1740, -1842], pad: { at: 170, turn: 0.55, turns: 3 },
    falls: [[7, 306], [9, 306], [6, 307], [3, 309], [4, 310], [8, 310], [5, 312], [1, 321]], end: [-1668.49, 3, -2186.089],
  },
  'along the great street': {
    way: 6500, seed: 7, from: [-976, -464], to: [696, 205],
    falls: [[6, 295], [7, 296], [3, 297], [4, 298], [8, 298], [9, 299], [5, 306]], end: [186.676, 3, 10.963],
  },
  'into a wall': { way: 4500, seed: 5, from: [-2009, -1184], to: [-1160, -538], falls: [] },
};

for (const [name, { way, seed, from, to, pad, falls: wanted, end }] of Object.entries(THROWS)) {
  test(`a throw ${name}: each pin falls in the same step as in the original`, () => {
    const { arena, bowling, run } = bowlAt(11, { way, seed, places: lane(from, to) });
    const { falls, note } = fallsOf(bowling);
    run(throwing(pad), 640, note);
    assert.deepEqual(falls, wanted);
    if (end) near(arena.find(HAMMER, -1).position, end, 0.2);
  });
}

test('a throw that she can\'t make yet leaves her aiming, and the next press counts', () => {
  const { arena: { player }, bowling, run } = bowlAt(11, { way: 800, seed: 1, places: lane([-1796, -1716], [-1393, -3064]) });
  const { bowl } = player;
  let asked = 0;
  player.bowl = function refusedOnce() {
    asked += 1;
    return asked > 1 && bowl.call(this);
  };
  let flies = 0;
  run((t) => ({ r2: t >= 5 ? 1 : 0, square: [90, 150, 200].includes(t) ? 1 : 0 }), 400, (t) => { if (bowling.ballInFlight) flies ||= t; });
  assert.equal(asked, 2);
  assert.ok(flies > 200, `it flies from step ${flies} on`);
});

test('with the second throw the last three fall and it is won, in the same step as in the original', () => {
  const places = lane([-1528, -688], [-194, -169]);
  const { arena, bowling, battle, run } = bowlAt(11, { way: 5500, seed: 8, places });
  const { falls, note } = fallsOf(bowling);
  const once = throwing({ turn: 0.55, turns: 2 });
  let won = 0;
  run((t) => once((t - 1) % 640 + 1), 960, (t) => {
    note(t);
    if (!won && bowling.result === 0) won = t;
    if (t !== 640) return;
    // she stands there again, with the hammer at her feet
    for (const n of [HAMMER, 101]) {
      const one = arena.find(n, -1);
      one.setPosition(places[n].slice(0, 3));
      one.setTurn(turnOfYaw(places[n][3]));
    }
    arena.find(HAMMER, -1).body.velocity = [0, 0, 0];
  });
  assert.deepEqual(falls, [[6, 281], [7, 282], [8, 283], [9, 284], [5, 287], [4, 289], [3, 292], [1, 952], [0, 953], [2, 955]]);
  assert.deepEqual([won, battle.result], [956, 1]);
});

test('the dust of the falling hammer rises from where it has come to in that step, even under the ground, as in the original', () => {
  const { arena, run } = bowlAt(11, { way: 800, seed: 3, places: { 101: [-2350, 2, -250, 0], [HAMMER]: [-2300, 300, -700, 0] } });
  const dusts = [];
  run(() => ({}), 60, (t) => {
    const dust = arena.characters.find(({ n }) => n === DUST);
    if (dust && dusts.length === 0) dusts.push(t, ...dust.position);
  });
  assert.equal(dusts[0], 48);
  near(dusts.slice(1), [-2300, -6.62, -700], 0.05);
  near(arena.find(HAMMER, -1).position, [-2300, 3, -700], 0.05);
});

test('with the hammer in her hands she hangs at the corner of a house, as in the original', () => {
  const { arena, run } = bowlAt(11, { way: 8500, seed: 9, places: lane([-1960, -840], [-1870, -797]) });
  const { player } = arena;
  const goal = [-2100, -800];
  const places = {};
  run((t) => ({ r2: t >= 5 ? 1 : 0, ...(t >= 90 ? stickAlong(arena, [goal[0] - player.position[0], goal[1] - player.position[2]]) : {}) }), 500, (t) => {
    if (t % 100 === 0) places[t] = [...player.position];
  });
  assert.equal(player.held.n, HAMMER);
  near(places[200], [-1990.625, 2, -847.205], 0.1);
  near(places[300], [-2002.496, 2, -836.485], 0.1);
  near(places[400], [-1972.927, 2, -840.448], 0.1);
  near(places[500], [-1996.977, 2, -837.947], 0.1);
});
