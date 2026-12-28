// When a fight can be paused: in the real ones, from the moment on in which the player has the controls (0x3393d0).
// Run with: node --test rewrite/test/
import assert from 'node:assert/strict';
import test from 'node:test';

import { SECOND, begin, step, tell, until } from './telling.mjs';

/** Fight `id` from its first step on. Gives the seconds until it can be paused, and until its start script is over. */
function timesOf(id) {
  const game = tell({ scripts: { 'adv/t': `<battle ${id}>` } });
  const { story } = game;
  story.start({ name: 't' });
  const isFree = () => {
    const { battle } = story;
    battle?.arena.pad.set({ circle: Number(battle.frozen && game.audio.now % 10 < 2) }); // takes a big text away
    return Boolean(battle?.arena.player?.thinks);
  };
  const free = until(game, () => {
    const free = isFree();
    assert.equal(Boolean(story.battle?.canPause), free);
    return free;
  });
  const fight = until(game, () => isFree() && story.battle.phase === 'fight');
  return [free, free + fight].map((steps) => steps / SECOND);
}

test('the scene before fight 3 can not be paused', () => {
  const [free, fight] = timesOf(3);
  assert.ok(free > 5 && fight - free < 0.1, `${free} and ${fight}`);
});

test('fights 5, 10 and 14 can be paused while their start script still talks', () => {
  for (const id of [5, 10, 14]) {
    const [free, fight] = timesOf(id);
    assert.ok(free < 1 && fight - free > 5, `fight ${id}: ${free} and ${fight}`);
  }
});

test('there is no pause any more once the player falls', () => {
  const game = begin(1);
  const { battle, arena } = game;
  assert.equal(battle.canPause, true);
  arena.player.hp = 0;
  arena.player.die();
  assert.deepEqual([battle.phase, battle.canPause], ['fight', false]);
  battle.pause();
  assert.equal(battle.paused, false);
  step(game);
  assert.equal(battle.canPause, false);
});
