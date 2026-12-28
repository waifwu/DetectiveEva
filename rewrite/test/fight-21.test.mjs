// Fight 21, the second part of the bowling: Eva 01 runs to Unit 02 at the station, past the pins or round them.
// The numbers of "as in the original" were measured by running the original's own code with the same places, dice and
// input.
// Run with: node --test rewrite/test/
import assert from 'node:assert/strict';
import test from 'node:test';

import { Assets } from '../engine/assets.mjs';
import { READY } from '../engine/battle/fight.mjs';
import { STATE } from '../engine/battle/states.mjs';
import { readData } from './assets.mjs';
import { BowlingPlayer } from './bowling-player.mjs';
import { bowlAt } from './bowling-scene.mjs';
import { begin, SECOND, skipping, step, tell, until } from './telling.mjs';

const UNIT02 = 317;
const LIMIT = 11000; // cmn[0x1d8]
const LAST_WORDS = 'snj020010064';
const JINGLE_LOST = 26;

// She runs up to the pins, and is struck on the second try. The first time the pin gives it up.
const STRUCK = { way: 3500, seed: 8, places: { 101: [-646, 2, -334, 1.2] } };
const runsThere = (t) => (t < 300 ? { lx: -1, ly: -0.3 } : { ly: t < 500 ? 1 : 0 });

/** Lets a player have the controller until the fight is decided, and says how many steps it took. */
function play(game) {
  const { battle } = game.story;
  const player = new BowlingPlayer(battle.arena);
  return until(game, () => {
    if (battle.phase === 'fight') battle.arena.pad.set(player.next());
    return battle.phase === 'end';
  });
}

test('the story leads into the fight, and who has come to Unit 02 goes on with what he has left', () => {
  const game = tell({ scripts: { 'adv/t': '<btlstate mode_bowling>\n<battle 308>' } });
  const { story, troubles } = game;
  assert.ok(READY.has(21));
  story.start({ name: 't' });
  until(game, skipping(game, () => story.battle));
  assert.deepEqual([story.battle.id, story.variables.number(11), story.variables.number(10)], [21, 21, 0]);
  until(game, () => story.battle.phase === 'fight');
  const { battle } = story;
  const { arena, bowling } = battle;
  assert.deepEqual([bowling.pins.length, arena.player.hp, arena.find(UNIT02, -1).loading], [10, 100, false]);
  const steps = play(game);
  assert.ok(steps < 60 * SECOND, `${steps} steps`);
  const [there, here] = [arena.find(UNIT02, -1).position, arena.player.position];
  assert.ok(Math.hypot(there[0] - here[0], there[2] - here[2]) < 500);
  assert.deepEqual([battle.result, battle.givenUp, story.variables.number(10)], [1, false, 1]);

  arena.player.hp = 41;
  const { way } = bowling;
  until(game, skipping(game, () => story.battle?.id === 11 && story.battle.phase === 'fight'));
  const next = story.battle;
  assert.equal(next.arena.player.hp, 41);
  assert.ok(next.bowling.way > way && next.bowling.way < way + 2 * SECOND, `the pins are where they were, at ${next.bowling.way}`);
  assert.deepEqual([story.over, troubles()], [null, []]);
});

test('a strike takes nine points, and nobody strikes twice without a rest, as in the original', () => {
  const { bowling, arena, run } = bowlAt(21, STRUCK);
  const seen = [];
  run(runsThere, 800, (t) => {
    const { isOn, hasRay } = bowling.strike;
    const now = [isOn, hasRay, arena.player.hp];
    if (now.join() !== seen.at(-1)?.slice(1).join()) seen.push([t, ...now]);
  });
  assert.deepEqual(seen, [
    [1, false, false, 100], [36, true, false, 100], [50, false, false, 100], // it has given it up
    [230, true, false, 100], [233, true, true, 100], [425, true, true, 91], [455, false, false, 91],
  ]);
  assert.equal(bowling.way, 3780.5); // the way stood still while they struck
});

test('who has no points left has lost, and all three parts begin anew', () => {
  const game = bowlAt(21, STRUCK);
  const { story, audio, battle, arena, troubles } = game;
  arena.player.hp = 9; // the twelfth strike
  game.run(runsThere, 600, () => {});
  assert.deepEqual([arena.player.state, arena.player.hp, battle.phase], [STATE.dying, 0, 'end']);
  assert.deepEqual([battle.result, story.variables.number(10)], [2, 2]);
  audio.heard = [];
  until(game, () => story.request, 10 * SECOND);
  assert.deepEqual(audio.heard, [LAST_WORDS, JINGLE_LOST]);
  assert.deepEqual([story.request.type, story.request.id], ['continue', 10]);
  story.answer(true);
  until(game, () => story.battle.phase === 'fight');
  assert.deepEqual([story.battle.id, story.battle.arena.player.hp, story.variables.number(10), troubles()], [10, 100, 0, []]);
});

test('it is lost, too, when the pins have come too far', () => {
  const game = begin(21);
  game.battle.bowling.setWay(LIMIT - 5);
  until(game, () => game.battle.phase === 'end', SECOND);
  assert.equal(game.battle.result, 2);
  until(game, () => game.story.request, 10 * SECOND);
  assert.equal(game.story.request.id, 10);
});

test('a player who has had enough gives up, and the story goes on as if it was won', () => {
  const game = begin(21);
  const { story, battle } = game;
  story.skipFight();
  assert.deepEqual([battle.givenUp, battle.result], [true, 1]);
  until(game, skipping(game, () => story.battle?.id === 11));
});

test('files that come late, as in the page, hold up the start and nothing else', async () => {
  const late = (path) => new Promise((resolve) => { setImmediate(() => resolve(readData(path))); });
  const game = tell({ scripts: { 'adv/t': '<battle 21>' }, assets: new Assets(late) });
  const { story } = game;
  story.start({ name: 't' });
  for (let steps = 0; story.battle?.phase !== 'fight'; steps += 1) {
    assert.ok(steps < 20 * SECOND, `waits in vain at ${story.location}`);
    step(game);
    await new Promise(setImmediate);
  }
  assert.equal(story.battle.arena.find(UNIT02, -1).loading, false);
  play(game);
  assert.equal(story.battle.result, 1);
});

test('five metres from Unit 02 is near enough, as in the original', () => {
  const { battle, run } = bowlAt(21, { way: 1000, seed: 4, places: { 101: [80, 2, -3875, Math.PI / 2] } });
  let won = 0;
  run((t) => ({ ly: t >= 20 ? -1 : 0 }), 60, (t) => { if (!won && battle.result === 1) won = t; });
  assert.equal(won, 43);
});
