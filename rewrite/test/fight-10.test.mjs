// Fight 10, the first part of the bowling: Eva 01 looks for the Positron Hammer in the streets, while ten pins come
// along their way. She has to take hold of 316, which lies in a narrow alley.
// The numbers of "as in the original" were measured by running the original's own code with the same places, dice and
// input.
// Run with: node --test rewrite/test/
import assert from 'node:assert/strict';
import test from 'node:test';

import { Assets } from '../engine/assets.mjs';
import { READY } from '../engine/battle/fight.mjs';
import { readData } from './assets.mjs';
import { BowlingPlayer } from './bowling-player.mjs';
import { bowlAt } from './bowling-scene.mjs';
import { begin, SECOND, skipping, step, tell, until } from './telling.mjs';

const LYING = 316;
const PIN = 303;
const LIMIT = 11000; // cmn[0x1d8]
const LAST_WORDS = 'snj020010064';
const JINGLE_LOST = 26;

/** Lets a player have the controller until the fight is decided, and says how many steps it took. */
function play(game) {
  const { battle } = game.story;
  const player = new BowlingPlayer(battle.arena);
  return until(game, () => {
    if (battle.phase === 'fight') battle.arena.pad.set(player.next());
    return battle.phase === 'end';
  });
}

test('the story leads into the fight, and who has found the hammer goes on with what he has left', () => {
  const game = tell({ scripts: { 'adv/t': '<btlstate mode_bowling>\n<battle 309>' } }); // the end of 06/06
  const { story, troubles } = game;
  assert.ok(READY.has(10));
  story.start({ name: 't' });
  until(game, skipping(game, () => story.battle));
  assert.deepEqual([story.battle.id, story.variables.number(11), story.variables.number(10)], [10, 10, 0]);
  until(game, () => story.battle.phase === 'fight');
  const { battle } = story;
  const { arena, bowling } = battle;
  const eva = arena.player;
  assert.deepEqual([bowling.pins.length, bowling.ball, eva.hp, eva.mind.constructor.name], [10, null, 100, 'BowlerMind']);
  const steps = play(game);
  assert.ok(steps < 30 * SECOND, `${steps} steps`);
  assert.deepEqual([battle.result, battle.givenUp, story.variables.number(10), eva.held.n], [1, false, 1, LYING]);

  eva.hp = 73;
  const { way } = bowling;
  until(game, skipping(game, () => story.battle?.id === 21 && story.battle.phase === 'fight'));
  const next = story.battle;
  assert.equal(next.arena.player.hp, 73);
  assert.ok(next.bowling.way > way && next.bowling.way < way + 2 * SECOND, `the pins are where they were, at ${next.bowling.way}`);
  assert.deepEqual([story.over, troubles()], [null, []]);
});

test('when the pins have come too far it is lost, and all three parts begin anew', () => {
  const game = begin(10, { scripts: { 'adv/t': '<btlstate mode_bowling>\n<battle 10>' } });
  const { story, audio, battle, troubles } = game;
  const { bowling } = battle;
  assert.equal(bowling.speed, 0.5); // so 22000 steps, or six minutes, for all three
  bowling.setWay(LIMIT - 50);
  const steps = until(game, () => battle.phase === 'end');
  assert.ok(steps > 95 && steps < 110, `${steps} steps`);
  assert.deepEqual([battle.result, story.variables.number(10)], [2, 2]);
  audio.heard = [];
  until(game, () => story.request, 10 * SECOND);
  assert.deepEqual(audio.heard, [LAST_WORDS, JINGLE_LOST]);
  assert.deepEqual([story.request.type, story.request.id], ['continue', 10]);

  story.answer(true);
  until(game, () => story.battle.phase === 'fight');
  assert.notEqual(story.battle, battle);
  assert.ok(story.battle.bowling.way < 300);
  assert.deepEqual([story.battle.arena.player.hp, story.variables.number(10), troubles()], [100, 0, []]);
});

test('a player who has had enough gives up, and the story goes on as if it was won', () => {
  const game = begin(10, { scripts: { 'adv/t': '<btlstate mode_bowling>\n<battle 10>' } });
  const { story, battle } = game;
  battle.arena.player.hp = 20;
  story.skipFight();
  assert.deepEqual([battle.givenUp, battle.result], [true, 1]);
  until(game, skipping(game, () => story.battle?.id === 21 && story.battle.phase === 'fight'));
  assert.equal(story.battle.arena.player.hp, 100);
});

test('files that come late, as in the page, hold up the start and nothing else', async () => {
  const late = (path) => new Promise((resolve) => { setImmediate(() => resolve(readData(path))); });
  const game = tell({ scripts: { 'adv/t': '<battle 10>' }, assets: new Assets(late) });
  const { story } = game;
  story.start({ name: 't' });
  for (let steps = 0; story.battle?.phase !== 'fight'; steps += 1) {
    assert.ok(steps < 20 * SECOND, `waits in vain at ${story.location}`);
    step(game);
    await new Promise(setImmediate);
  }
  const { arena } = story.battle;
  assert.deepEqual([arena.characters.filter(({ n }) => n === PIN).length, arena.find(LYING, -1).loading], [10, false]);
  play(game);
  assert.equal(story.battle.result, 1);
});

test('316 is in her hands as soon as she closes them, as in the original', () => {
  const { arena, battle, run } = bowlAt(10, { way: 1000, seed: 4, places: { 101: [-280, 2, -1947, 0] } });
  let held = 0;
  let won = 0; // a step after the last one that was compared
  run((t) => ({ r2: t >= 5 ? 1 : 0 }), 40, (t) => {
    if (!held && arena.player.held?.n === LYING) held = t;
    if (!won && battle.result === 1) won = t;
  });
  assert.deepEqual([held, won], [32, 34]);
});

test('a pin that is about to strike gives it up if the last wall behind Eva 01 is nearer to it, as in the original', () => {
  const { bowling, arena, run } = bowlAt(10, { way: 100, seed: 9, places: { 101: [-1420, 2, -2300, 0] } });
  const strikes = [];
  run(() => ({}), 500, (t) => {
    const { isOn, hasRay } = bowling.strike;
    assert.ok(!hasRay);
    if (isOn !== (strikes.length % 2 === 1)) strikes.push(t);
  });
  assert.deepEqual([strikes, bowling.way, arena.player.hp], [[383, 385], 349, 100]);
});
