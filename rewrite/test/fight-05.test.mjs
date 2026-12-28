// Fight 5, from the story in chapter 5 and on into fight 6: an angel that nobody sees. The fork struck on a building
// tells where it is, struck on the knee beside it makes it solid, and only then can Eva 00 hit it. One hit is enough.
// The numbers of "as in the original" were measured by running the original's own code with the same places, dice and
// input.
// Run with: node --test rewrite/test/
import assert from 'node:assert/strict';
import test from 'node:test';

import { Assets } from '../engine/assets.mjs';
import { padAt, parseInput } from '../engine/battle/pad.mjs';
import { READY } from '../engine/battle/fight.mjs';
import { STATE } from '../engine/battle/states.mjs';
import { readHits, Solids } from '../formats/hits.mjs';
import { readData } from './assets.mjs';
import { measured, playFork, put } from './fork-player.mjs';
import { begin, SECOND, skipping, step, tell, until } from './telling.mjs';

const HIS_LAST_WORDS = 'snj020010064';
const JINGLE_LOST = 26;
const near = (value, wanted, by, what) => assert.ok(Math.abs(value - wanted) <= by, `${what}: ${value} is not ${wanted}`);

/** The fight once the help text at its beginning is gone, with those who take part. */
function start(options) {
  const game = begin(5, options);
  const { arena } = game;
  until(game, () => game.battle.frozen, 2 * SECOND);
  arena.pad.set({ circle: 1 });
  until(game, () => !game.battle.frozen, SECOND);
  arena.pad.set({});
  step(game);
  return { ...game, own: arena.find(101, -1), rei: arena.find(104, -1), angel: arena.find(214, -1) };
}

// The story

test('chapter 5 leads into the fight, and one hit on the angel leads on into fight 6, as they are', () => {
  const game = tell({ scripts: { 'adv/t': '<btlstate mode_sound>\n<battle 205>' } }); // the end of 05/13
  const { story, troubles } = game;
  assert.ok(READY.has(5) && READY.has(6));
  story.start({ name: 't' });
  until(game, skipping(game, () => story.battle));
  assert.deepEqual([story.battle.id, story.variables.number(11), story.variables.number(10)], [5, 5, 0]);
  until(game, () => story.battle.phase === 'fight');
  const { battle } = story;
  const { arena } = battle;
  const [own, rei, angel] = [101, 104, 214].map((n) => arena.find(n, -1));
  assert.deepEqual([own.hp, rei.hp, angel.hp], [100, 100, 3]);
  assert.deepEqual([own, rei, angel].map(({ mind }) => mind.constructor.name), ['PlayerMind', 'AngelHunterMind', 'SoundAngelMind']);
  assert.deepEqual([own.type, own.isFriend(rei), own.isFriend(angel)], [5, true, false]);
  assert.deepEqual([305, 307, 308, 309, 310, 314, 315].map((n) => arena.objects.filter((one) => one.n === n).length), [1, 1, 1, 1, 1, 2, 4]);
  rei.hp = 87;
  playFork(game);
  assert.deepEqual([battle.result, battle.givenUp, story.variables.number(10), angel.hp], [1, false, 1, 2]);
  const [ownState, reiState] = [own, rei].map(({ hp, position }) => ({ hp, position: [...position] }));
  until(game, skipping(game, () => story.battle?.id === 6 && story.battle.arena.find(214, -1)));
  const next = [101, 104, 214].map((n) => story.battle.arena.find(n, -1));
  assert.deepEqual(next.map(({ hp }) => hp), [ownState.hp, reiState.hp, 3], 'the angel is a new one');
  [ownState, reiState].forEach(({ position }, i) => [0, 2].forEach((axis) => near(next[i].position[axis], position[axis], 1, 'place')));
  assert.deepEqual([story.over, troubles()], [null, []]);
});

test('its blows hurt both, and without points of one of them the fight is lost and offered again', () => {
  for (const loser of ['own', 'rei']) {
    const game = start({ seed: 1 });
    const { story, audio, battle, own, rei, angel, troubles } = game;
    game[loser].hp = 10; // Eva 00 wins long before the angel has struck ten times
    battle.events = battle.events.filter(({ kind }) => kind !== 'win'); // it strikes back only if it lives on
    const other = loser === 'own' ? rei : own;
    measured(game, 9, { 18: () => put(angel, [500, 2, 300]) });
    game.arena.pad.set({ cross: 1 });
    step(game);
    game.arena.pad.set({});
    until(game, () => battle.phase === 'end', 12 * SECOND);
    assert.deepEqual([game[loser].hp, other.hp, battle.result, story.variables.number(10)], [0, 90, 2, 2]);
    audio.heard = [];
    until(game, () => story.request, 10 * SECOND);
    assert.deepEqual(audio.heard, [HIS_LAST_WORDS, JINGLE_LOST]);
    assert.deepEqual([story.request.type, story.request.id], ['continue', 5]);
    story.answer(true);
    until(game, () => story.battle.phase === 'fight');
    assert.deepEqual([101, 104, 214].map((n) => story.battle.arena.find(n, -1).hp), [100, 100, 3]);
    assert.deepEqual([story.variables.number(10), troubles()], [0, []]);
  }
});

test('a player who has had enough gives up, and the next fight begins with all points', () => {
  const game = start();
  const { story, battle, own } = game;
  own.hp = 40;
  story.skipFight();
  assert.deepEqual([battle.givenUp, battle.result], [true, 1]);
  until(game, skipping(game, () => story.battle?.id === 6 && story.battle.phase === 'fight'));
  assert.equal(story.battle.arena.find(101, -1).hp, 100);
});

test('files that come late, as in the page, hold up the start and nothing else', async () => {
  const game = tell({
    scripts: { 'adv/t': '<battle 5>' },
    assets: new Assets((path) => new Promise((resolve) => { setImmediate(() => resolve(readData(path))); })),
  });
  const { story } = game;
  story.start({ name: 't' });
  let beat = 0;
  let steps = 0;
  for (; story.battle?.phase !== 'fight' || story.battle.frozen; steps += 1) {
    assert.ok(steps < 60 * SECOND, `waits in vain at ${story.location}`);
    beat = 1 - beat;
    if (story.battle) story.battle.arena.pad.set({ circle: beat });
    step(game);
    await new Promise(setImmediate);
  }
  const { arena } = story.battle;
  assert.deepEqual([101, 104, 214].map((n) => arena.find(n, -1).hp), [100, 100, 3]);
  assert.ok(arena.characters.some(({ n }) => n === 402), 'the fork is in her hand');
  playFork(game);
  assert.equal(story.battle.result, 1);
});

// The angel that isn't there

test('nobody finds the angel or hits it before the small wave, and it stands in nobody\'s way', () => {
  const game = start();
  const { arena, own, rei, angel } = game;
  assert.deepEqual([angel.away, angel.dissolved, angel.collides.move, angel.gone], [true, true, false, false]);
  assert.ok(angel.layout.meshes.every(({ node }) => angel.materials.get(node).alpha === 0));
  assert.deepEqual([arena.fighters.includes(angel), arena.present.includes(angel)], [true, false]);
  assert.deepEqual([rei.mind.nearestEnemy(), rei.mind.others()], [null, [own]]);
  own.attack(1);
  own.commit();
  angel.takeHit(own, 1);
  assert.equal(angel.hp, 3);
  angel.setPosition([500, 2, 100]);
  for (const one of [own, rei]) one.mindOff = true;
  const wave = until(game, () => arena.effects.some(({ n }) => n === 416), 5 * SECOND);
  assert.ok(wave > 60 && !angel.away, 'seen as soon as it begins to appear');
  assert.equal(angel.dissolved, true, 'but no blow reaches it yet');
  until(game, () => !angel.dissolved, 4 * SECOND);
  assert.equal(rei.mind.nearestEnemy(), angel);
});

test('it goes in two steps, and the second one is asked for even if no blow reaches it any more', () => {
  const { angel } = start();
  const { mind } = angel;
  const asked = [];
  angel.dissolved = false;
  angel.attack = (n) => { asked.push(n); return true; };
  mind.setState('dissolve');
  mind.think(1);
  angel.dissolved = true;
  mind.think(1);
  assert.deepEqual(asked, [0, 3]); // 0x327910
  mind.think(1);
  assert.equal(mind.state, 'wander');
});

test('Eva 00 takes the first angel there is, however near another one stands, and never a friend', () => {
  const { own, rei } = start();
  const { mind } = rei;
  const [x, y, z] = rei.position;
  const angels = [[rei.side, 50], [0, 900], [0, 100]].map(([side, far]) => ({ type: 6, side, death: false, position: [x + far, y, z] }));
  mind.others = (fits) => [own, ...angels].filter(fits);
  mind.target = null;
  mind.setState('search');
  mind.think(1);
  assert.equal(mind.target, angels[1]); // 0x327fc0
});

test('after five large waves that it was told of, three lines say what would help more', () => {
  const game = start({ seed: 1 });
  const { arena, battle, story } = game;
  measured(game, 3);
  const said = [];
  const { say } = battle;
  battle.say = (request) => {
    const granted = say.call(battle, request);
    if (granted) said.push([request.line, request.speaker]);
    return granted;
  };
  const strikes = parseInput([100, 410, 720, 1030, 1340, 1650].map((t) => `${t} square`).join('\n'));
  let answers = 0;
  let seen = false;
  for (let t = 1; t < 2400; t += 1) {
    arena.pad.set(padAt(strikes, t));
    step(game);
    const now = arena.effects.some(({ n }) => n === 415);
    if (now && !seen) answers += 1;
    seen = now;
  }
  assert.equal(answers, 6);
  assert.deepEqual(said, [[159, -1], [160, -1], [161, -1]]);
  assert.ok(story.lines[161]);
});

// The waves

test('the ball of a wave grows with its clip, but is felt only as far as the balls of its tree reach', () => {
  const hits = (n) => readHits(new Uint8Array(readData(`chr/${n}/mod/${n}.hat`)).buffer);
  const at = (x) => { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; m[12] = x; return m; };
  const wave = new Solids(hits(403), 0xffff);
  const other = new Solids(hits(413), 0xffff);
  const place = (solids, x) => solids.place(() => at(x));
  place(wave, 0);
  place(other, 400);
  const touches = () => Boolean(wave.touch(other));
  assert.equal(touches(), false);
  wave.resize(227, 850);
  assert.equal(touches(), true);
  wave.resize(227, 6250);
  place(other, 5000);
  assert.equal(touches(), false, 'the ball around all of 403 stays at 3532 cm');
  place(other, 3400);
  assert.equal(touches(), true);
});
