// A story for tests that runs fights: with the disc's own scripts, sound that can't be heard, and notes of what went wrong.
import assert from 'node:assert/strict';

import { Stage } from '../engine/stage.mjs';
import { Story } from '../engine/story.mjs';
import { readExtras } from '../extras.mjs';
import { createAssets } from './assets.mjs';
import { Clock } from './clock.mjs';
import { picture, readScript } from './files.mjs';

export const SECOND = 60;

/** Notes what the story asks of the sound, too. */
class Ear extends Clock {
  heard = [];
  voice(name) { this.heard.push(name); super.voice(name); }
  jingle(n) { this.heard.push(n); super.jingle(n); }
}

/** A story that is about to begin. `scripts` replaces some of the disc's. */
export function tell({ seed = 1, scripts = {}, assets = createAssets() } = {}) {
  const audio = new Ear();
  const events = [];
  const story = new Story({
    script: (path) => scripts[path] ?? readScript(path),
    stage: new Stage(picture),
    audio,
    assets,
    lines: readExtras().lines,
    random: () => 0.3,
    seed,
    listen: (event, detail) => events.push([event, detail]),
  });
  const troubles = () => events.filter(([event]) => ['dropped', 'unknown', 'missing'].includes(event)).map(([event, { name, at }]) => `${event} ${name} ${at}`);
  return { story, audio, troubles };
}

export function step({ story, audio }) {
  story.update();
  audio.now += 1;
}

/** Steps until something happens, and how many it took. */
export function until(game, happens, most = 200 * SECOND) {
  let steps = 0;
  while (!happens()) {
    assert.ok(steps < most, `waits in vain at ${game.story.location}`);
    step(game);
    steps += 1;
  }
  return steps;
}

/** For `until`: skips cutscenes on the way to it. */
export function skipping({ story }, happens) {
  return () => {
    if (story.canSkipCutscene && !story.request) {
      story.askToSkip();
      story.update();
      story.answer(true);
    }
    if (story.window.waiting) story.press();
    return happens();
  };
}

/** Fight `id` alone, at the first step in which the player can do something. */
export function begin(id, options = {}) {
  const game = tell({ ...options, scripts: { 'adv/t': `<battle ${id}>`, ...options.scripts } });
  game.story.start({ name: 't' });
  until(game, () => game.story.battle?.phase === 'fight');
  const { battle } = game.story;
  return { ...game, battle, arena: battle.arena };
}
