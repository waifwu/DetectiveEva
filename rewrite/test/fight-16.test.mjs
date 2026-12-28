// Fight 16, from the story in chapter 16 and back into it: Doctor Katsuragi has to be beaten, two Evas help. The numbers
// of "as in the original" were measured by running the original's own code with the same places, dice and orders.
// Run with: node --test rewrite/test/
import assert from 'node:assert/strict';
import test from 'node:test';

import { Assets } from '../engine/assets.mjs';
import { READY } from '../engine/battle/fight.mjs';
import { STATE } from '../engine/battle/states.mjs';
import { turnOfYaw } from '../engine/battle/turns.mjs';
import { sharedRandom } from '../formats/particles.mjs';
import { readData } from './assets.mjs';
import { Striker } from './striker.mjs';
import { begin, SECOND, skipping, step, tell, until } from './telling.mjs';

const FIGHT = 16;
const [OWN, KATSURAGI, HELPERS] = [101, 218, [104, 102]];
const ALL = [OWN, ...HELPERS, KATSURAGI];
const [GROWS, WAVE] = [440, 441]; // what his blows make
const LAST_WORDS = 'snj02001069';
const JINGLE_LOST = 26;

const near = (value, wanted, by, what) => assert.ok(Math.abs(value - wanted) <= by, `${what}: ${value} is not ${wanted}`);

const find = ({ arena }, n) => arena.find(n, -1);

/** Lets a player who knows how it is done have the controller until the fight is decided. */
function win(game) {
  const { battle } = game.story;
  const player = new Striker(battle.arena, KATSURAGI, { guards: 250 });
  return until(game, () => {
    if (battle.phase === 'fight') battle.arena.pad.set(player.next());
    return battle.phase === 'end';
  });
}

// The story

test('chapter 16 leads into the fight, and a won one leads on', () => {
  const game = tell({ scripts: { 'adv/t': '<move 16/04>' } });
  const { story, troubles } = game;
  assert.ok(READY.has(FIGHT));
  story.start({ name: 't' });
  until(game, skipping(game, () => story.battle));
  assert.deepEqual([story.battle.id, story.variables.number(11), story.variables.number(10)], [FIGHT, FIGHT, 0]);
  until(game, () => story.battle.phase === 'fight');
  const { battle } = story;
  const { arena } = battle;
  assert.deepEqual(ALL.map((n) => arena.find(n, -1).hp), [100, 100, 100, 90]);
  assert.equal(arena.player.n, OWN);
  win(game);
  assert.deepEqual([battle.result, battle.givenUp, story.variables.number(10), arena.find(KATSURAGI, -1).hp], [1, false, 1, 0]);
  assert.ok(arena.player.hp > 0);
  assert.deepEqual(HELPERS.map((n) => arena.find(n, -1).hp), [100, 100], 'nothing hurts them');
  until(game, () => !story.battle, 2 * SECOND);
  assert.equal(story.script.name, 'adv/16/05');
  until(game, () => story.window.waiting || story.request || story.inCutscene);
  assert.deepEqual([story.over, troubles()], [null, []]);
});

test('who does nothing is beaten in three to four minutes, and asked whether to try again', () => {
  const game = begin(FIGHT);
  const { story, audio, battle, arena, troubles } = game;
  const lost = new Map();
  let before = arena.player.hp;
  const steps = until(game, () => {
    const { hp } = arena.player;
    if (hp !== before) lost.set(before - hp, (lost.get(before - hp) ?? 0) + 1);
    before = hp;
    return arena.player.death;
  }, 300 * SECOND);
  assert.ok(steps > 150 * SECOND, `${steps} steps`);
  assert.ok(lost.get(1) >= 5 && lost.get(2) >= 20 && lost.get(5) >= 1, `blows of 1, 2 and 5 points: ${[...lost].join(' ')}`);
  until(game, () => battle.phase === 'end', 11 * SECOND);
  assert.deepEqual([battle.result, story.variables.number(10)], [2, 2]);
  audio.heard = [];
  const wait = until(game, () => story.request, 10 * SECOND);
  near(wait, 300, 5, 'steps of the end');
  assert.deepEqual(audio.heard, [LAST_WORDS, JINGLE_LOST]);
  assert.deepEqual([story.request.type, story.request.id], ['continue', FIGHT]);

  story.answer(true);
  assert.notEqual(story.battle, battle);
  until(game, () => story.battle.phase === 'fight');
  assert.deepEqual([story.battle.arena.player.hp, story.variables.number(10)], [100, 0]);
  win(game);
  until(game, () => !story.battle, 2 * SECOND);
  assert.deepEqual([story.script.name, troubles()], ['adv/16/05', []]);
});

test('a player who has had enough gives up, and the story goes on as if it was won', () => {
  const game = begin(FIGHT);
  const { story, battle } = game;
  story.skipFight();
  assert.deepEqual([battle.givenUp, battle.result], [true, 1]);
  until(game, () => !story.battle, 2 * SECOND);
  assert.deepEqual([story.script.name, story.variables.number(10)], ['adv/16/05', 1]);
});

test('files that come late, as in the page, hold up the start and nothing else', async () => {
  const game = tell({
    scripts: { 'adv/t': `<battle ${FIGHT}>` },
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
  const own = standStill({ arena });
  put(find({ arena }, KATSURAGI), 400);
  find({ arena }, KATSURAGI).attack(2);
  assert.equal(until(game, () => own.hp < 100, 2 * SECOND), 78, 'the files of what he makes are here, too');
});

test('without what his blow makes the fight goes on, only that blow does nothing', () => {
  const game = begin(FIGHT, { assets: new Assets((path) => (path === `chr/${GROWS}/mod/${GROWS}.rp2` ? null : readData(path))) });
  const own = standStill(game);
  put(find(game, KATSURAGI), 400);
  find(game, KATSURAGI).attack(2);
  for (let i = 0; i < 3 * SECOND; i += 1) step(game);
  assert.deepEqual([game.battle.phase, own.hp], ['fight', 100]);
});

// As in the original

/** Nobody thinks, the helpers are far away. */
function standStill(game) {
  for (const n of ALL) find(game, n).mindOff = true;
  find(game, 102).setPosition([-1400, 2, 600]);
  find(game, 104).setPosition([-1700, 2, 600]);
  return find(game, OWN);
}

/** Before the player, that far away and with his face to him. */
function put(one, distance) {
  one.setPosition([-2050, 2, -1050 - distance]);
  one.setTurn(turnOfYaw(Math.PI));
}

/** He gets an order, and somewhen another one. When the player is hit, his points then, and when effects come and go. */
function blow(technique, { distance = 400, hurtAt = null, steps = 260 }) {
  const game = begin(FIGHT);
  const own = standStill(game);
  const him = find(game, KATSURAGI);
  put(him, distance);
  for (let i = 0; i < 9; i += 1) step(game);
  him.attack(technique);
  let hit = null;
  const there = { from: null, to: null };
  for (let t = 1; t <= steps; t += 1) {
    if (t - 1 === hurtAt) him.hurt(1);
    step(game);
    const effect = game.arena.characters.some(({ n }) => n === GROWS || n === WAVE);
    if (effect) there.from ??= t;
    else if (there.from !== null) there.to ??= t;
    if (own.hp < 100) hit ??= { t, hp: own.hp };
  }
  return { hit, there, place: own.position };
}

test('what he makes comes nearer and strikes with the points of his blow, as in the original', () => {
  for (const [distance, t] of [[300, 73], [400, 78], [460, 81], [500, 83]]) {
    const { hit, place } = blow(2, { distance });
    assert.deepEqual(hit, { t, hp: 98 }, `from ${distance} cm`);
    near(place[2], -1044.95, 0.1, 'he is hardly pushed');
  }
  const { hit, place } = blow(3, { steps: 320 });
  assert.deepEqual(hit, { t: 181, hp: 85 });
  near(place[0], -2350.96, 1, 'x, after a long flight');
  near(place[2], -62.54, 1, 'z');
});

test('it fades if he is stopped before it is ready, and goes on alone after that, as in the original', () => {
  assert.deepEqual(blow(2, { hurtAt: 30 }), { hit: null, there: { from: 8, to: 84 }, place: [-2050, 2, -1050] });
  const { hit, there } = blow(2, { hurtAt: 62 });
  assert.deepEqual([hit, there], [{ t: 78, hp: 98 }, { from: 8, to: 140 }]);
});

/** `[step, state, slot]`: he takes hold of the player, strikes him, and lets him go. */
const HISTORY = {
  [OWN]: [[214, 2, 102], [236, 16, 108], [442, 14, 109]],
  104: [[199, 3, 15], [227, 1, 1], [454, 3, 15]],
  102: [[254, 3, 15]],
  [KATSURAGI]: [
    [23, 1, 1], [24, 3, 10], [84, 1, 1], [87, 3, 15], [160, 1, 1], [161, 12, 100], [214, 2, 102], [235, 11, 116], [437, 1, 1],
    [442, 3, 15], [452, 1, 1], [453, 12, 100],
  ],
};
/**
 * `[step, points of the player, how many cm off, his place, 104, 102, Katsuragi]`, x and z. When two bodies press on each
 * other a hair's breadth becomes centimetres: after step 313 the places are only near those of the original.
 */
const PLACES = [
  [150, 100, 0.1, [-2050, -1050], [-2200, -950], [-2050, -850], [-1959.6, -1306.1]],
  [300, 100, 0.1, [-2078.2, -970], [-2172.1, -772.2], [-2063.9, -824.3], [-2029.6, -1107.8]],
  [450, 95, 10, [-2178.3, -892.2], [-2172.1, -772.2], [-2067.2, -830.7], [-2057.3, -1056.1]],
];

test('left alone all four do the same as in the original, step for step', () => {
  // There the numbers for minds and eyes hang on all that was drawn before, so in both programs each thought got its own
  const thoughts = new WeakMap();
  const lots = (n, k) => sharedRandom(Math.imul(k * 256 + n + 7919, 0x9e3779b1) >>> 0);
  const game = tell({ scripts: { 'adv/t': `<battle ${FIGHT}>` } });
  const { story } = game;
  story.start({ name: 't' });
  const giveLots = () => {
    const { arena } = story.battle ?? {};
    for (const { n, mind } of arena?.fighters ?? []) {
      if (!mind || thoughts.has(mind)) continue;
      thoughts.set(mind, 0);
      const think = mind.think.bind(mind);
      mind.think = (dt) => {
        thoughts.set(mind, thoughts.get(mind) + 1);
        arena.draw = lots(n, thoughts.get(mind));
        think(dt);
      };
    }
  };
  until(game, () => {
    giveLots();
    return story.battle?.phase === 'fight';
  });
  const { arena } = story.battle;
  const four = ALL.map((n) => arena.find(n, -1));
  for (const one of four.slice(0, 3)) Object.assign(one, { lastTime: 0 }).player.time = 30; // of their breath
  four[0].setSync(0.431, true);
  arena.dice.seed(1);
  const history = Object.fromEntries(ALL.map((n) => [n, []]));
  const last = new Map(four.map((one) => [one, `${one.state}/${one.slot}`]));
  for (let t = 1; t <= 460; t += 1) {
    step(game);
    for (const one of four) {
      const now = `${one.state}/${one.slot}`;
      if (now !== last.get(one)) history[one.n].push([t, one.state, one.slot]);
      last.set(one, now);
    }
    const [, hp, most, ...places] = PLACES.find(([at]) => at === t) ?? [];
    if (hp) assert.equal(four[0].hp, hp, `points in step ${t}`);
    places.forEach((wanted, i) => [0, 2].forEach((axis, k) => near(four[i].position[axis], wanted[k], most, `step ${t}, ${four[i].n}`)));
  }
  assert.deepEqual(history, HISTORY);
  assert.equal(four[3].state, STATE.grab);
});
