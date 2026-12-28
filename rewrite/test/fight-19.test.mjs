// Fight 19, from the story and back into it: the first Otsugouki, 106, against Eva 01, with the Evas of Asuka and Rei
// about. The numbers of "as in the original" were measured by running the original's own code with the same places,
// dice and input.
// Run with: node --test rewrite/test/
import assert from 'node:assert/strict';
import test from 'node:test';

import { Assets } from '../engine/assets.mjs';
import { READY } from '../engine/battle/fight.mjs';
import { STATE } from '../engine/battle/states.mjs';
import { arrange } from './arrange.mjs';
import { readData } from './assets.mjs';
import { OtsuPlayer } from './otsu-player.mjs';
import { begin, SECOND, skipping, step, tell, until } from './telling.mjs';

const OTSU = 106;
const MASK = 337;
const HIS_LAST_WORDS = 'kwr2000002';
const JINGLE_LOST = 26;
const WINNING = 1; // a seed with which the player of these tests wins

const near = (value, wanted, by, what) => assert.ok(Math.abs(value - wanted) <= by, `${what}: ${value} is not ${wanted}`);
const maskOf = (arena) => arena.objects.find(({ n }) => n === MASK) ?? null;
const cast = (arena) => ({ own: arena.find(101, -1), foe: arena.find(OTSU, -1), rei: arena.find(104, -1), asuka: arena.find(102, -1) });

function start(options) {
  const game = begin(19, options);
  return { ...game, ...cast(game.arena) };
}

/** Lets a player have the controller until the fight is decided, and says how many steps it took. */
function play(game, options) {
  const { battle } = game.story;
  const player = new OtsuPlayer(battle.arena, OTSU, options);
  return until(game, () => {
    if (battle.phase === 'fight') battle.arena.pad.set(player.next());
    return battle.phase === 'end';
  });
}

/** Blows of `attacker` that land whatever stands between. */
function strike(attacker, victim, times = 1) {
  for (let i = 0; i < times; i += 1) {
    victim.takeHit(attacker, 1);
    victim.hitMemory = [];
  }
}

// The story

test('the story leads into the fight, and a won one leads on', () => {
  const game = tell({ seed: WINNING, scripts: { 'adv/t': '<battle 509>' } });
  const { story, troubles } = game;
  assert.ok(READY.has(19));
  story.start({ name: 't' });
  until(game, skipping(game, () => story.battle));
  assert.deepEqual([story.battle.id, story.variables.number(11), story.variables.number(10)], [19, 19, 0]);
  until(game, () => story.battle.phase === 'fight');
  const { battle } = story;
  const { own, foe, rei, asuka } = cast(battle.arena);
  assert.deepEqual([own, foe, rei, asuka].map(({ hp }) => hp), [100, 140, 100, 100]);
  assert.deepEqual([own, foe, rei, asuka].map(({ mind }) => mind.constructor.name), ['PlayerMind', 'FirstOtsuMind', 'BystanderMind', 'BystanderMind']);
  assert.deepEqual([own.isFriend(rei), own.isFriend(asuka), own.isFriend(foe)], [true, true, false]);
  assert.ok(foe.hidden.has(3));
  assert.equal(foe.ghosts.list.length, 2);
  play(game);
  assert.deepEqual([battle.result, battle.givenUp, story.variables.number(10), foe.hp], [1, false, 1, 0]);
  assert.ok(own.hp > 0);
  until(game, () => !story.battle, 5 * SECOND);
  until(game, () => story.inCutscene, SECOND);
  assert.match(story.location, /btl\/510/);
  assert.deepEqual([story.over, troubles()], [null, []]);
});

test('who only gets up again is beaten within two minutes, and asked whether to try again', () => {
  const game = start();
  const { story, audio, battle, own, foe, troubles } = game;
  let beat = 0;
  const steps = until(game, () => {
    beat = 1 - beat;
    game.arena.pad.set(own.state === STATE.down ? { square: beat } : {});
    return own.death;
  });
  assert.ok(steps > 40 * SECOND && steps < 120 * SECOND, `${steps} steps`);
  assert.equal(foe.hp, foe.hpMax);
  until(game, () => battle.phase === 'end', 11 * SECOND);
  assert.deepEqual([battle.result, story.variables.number(10)], [2, 2]);
  audio.heard = [];
  const wait = until(game, () => story.request, 10 * SECOND);
  near(wait, 420, 5, 'steps of the end');
  assert.deepEqual(audio.heard, [HIS_LAST_WORDS, JINGLE_LOST]);
  assert.deepEqual([story.request.type, story.request.id], ['continue', 19]);

  story.answer(true);
  until(game, () => story.battle.phase === 'fight');
  assert.notEqual(story.battle, battle);
  const again = cast(story.battle.arena);
  assert.deepEqual([again.own.hp, again.foe.hp, story.variables.number(10), troubles()], [100, 140, 0, []]);
});

test('a player who has had enough gives up, and the story goes on as if it was won', () => {
  const game = start();
  const { story, battle } = game;
  story.skipFight();
  assert.deepEqual([battle.givenUp, battle.result], [true, 1]);
  until(game, () => !story.battle, 5 * SECOND);
  until(game, () => story.inCutscene, SECOND);
  assert.match(story.location, /btl\/510/);
});

test('files that come late, as in the page, hold up the start and nothing else', async () => {
  const game = tell({
    scripts: { 'adv/t': '<battle 19>' },
    assets: new Assets((path) => new Promise((resolve) => { setImmediate(() => resolve(readData(path))); })),
  });
  const { story } = game;
  story.start({ name: 't' });
  for (let steps = 0; story.battle?.phase !== 'fight'; steps += 1) {
    assert.ok(steps < 20 * SECOND, `waits in vain at ${story.location}`);
    step(game);
    await new Promise(setImmediate);
  }
  const { arena } = story.battle;
  const { own, foe } = cast(arena);
  foe.hp = 40;
  strike(own, foe);
  const mask = maskOf(arena);
  assert.ok(mask && !mask.loading, 'it was there from the beginning');
  assert.deepEqual([arena.fighters.length, own.hp], [4, 100]);
  play(game);
  assert.ok(story.battle.result);
});

// The Otsugouki

test('its mask comes off when three tenths of its points are left, and it walks out of it', () => {
  const game = start();
  const { arena, own, foe } = game;
  own.attack(0);
  own.commit();
  foe.hp = 50;
  strike(own, foe);
  assert.ok(foe.hp / foe.hpMax > 0.3);
  assert.equal(maskOf(arena), null);
  const face = foe.nodePosition([0, 0, 0], 100);
  foe.hp = 43;
  strike(own, foe);
  const mask = maskOf(arena);
  assert.deepEqual(mask.position.map(Math.round), face.map(Math.round));
  strike(own, foe, 3);
  assert.equal(arena.objects.filter(({ n }) => n === MASK).length, 1);
  assert.ok(foe.touchesCharacter(mask) && foe.touchesCharacter(own) === false);
  for (let i = 0; i < 2 * SECOND; i += 1) step(game);
  assert.ok(Math.abs(mask.position[1] - mask.ground) < 40, 'it lies on the ground');
  assert.equal(mask.rec.caught, 1, 'and can be lifted');
});

test('hit on its way to somebody it leaps over his head', () => {
  const game = arrange(19, { ...ALONE, places: { ...ALONE.places, [OTSU]: [-227, 2, -730, 0] } });
  const { own, foe } = cast(game.arena);
  const { mind } = foe;
  own.mindOff = true;
  until(game, () => mind.state === 'move' && foe.state === STATE.walk, 20 * SECOND);
  strike(own, foe);
  assert.equal(mind.nextState, 'leap');
  until(game, () => foe.state === STATE.jump, 3 * SECOND);
  until(game, () => foe.state !== STATE.jump, 4 * SECOND);
  until(game, () => mind.state === 'choose', 2 * SECOND);
});

test('near by it goes on with its blows until three have landed', () => {
  const game = start();
  const { own, foe } = game;
  const { mind } = foe;
  own.setPosition([-300, 2, -1500]);
  foe.setPosition([-300, 2, -1300]);
  own.mindOff = true;
  until(game, () => mind.chains && foe.state === STATE.attack, 20 * SECOND);
  mind.onHitGiven();
  mind.onHitGiven();
  assert.deepEqual([mind.chains, mind.nextState], [true, null]);
  mind.onHitGiven();
  assert.deepEqual([mind.chains, mind.nextState], [false, 'move']);
});

// The two who stand about

test('the others are not hurt, but tell him after three blows in five seconds', () => {
  const game = start();
  const { battle, own, rei, asuka } = game;
  const said = [];
  battle.speech.say = ({ voice, line, speaker }) => { said.push([voice, line, speaker]); return true; };
  own.attack(0);
  own.commit();
  strike(own, rei, 2);
  assert.deepEqual(said, []);
  strike(own, rei);
  strike(own, asuka, 5);
  assert.equal(said.length, 2);
  const [first, second] = said;
  assert.ok([[140, 146, 3], [141, 147, 3]].some((one) => one.join() === first.join()), first.join());
  assert.ok([[142, 148, 4], [143, 149, 4]].some((one) => one.join() === second.join()), second.join());
  assert.deepEqual([rei.hp, asuka.hp], [100, 100]);
  for (let i = 0; i <= 5 * SECOND; i += 1) rei.mind.think(1);
  strike(own, rei, 2);
  assert.equal(said.length, 2, 'she has forgotten the first ones');
  strike(own, rei);
  assert.equal(said.length, 3);
});

// As in the original

/** The steps in which something changes, as `[step, ...values]`. */
function changesOf(values) {
  const found = [];
  let last = '';
  return { found, note(t) {
    const now = values();
    if (now.join() !== last) found.push([t, ...now]);
    last = now.join();
  } };
}

const ABOUT = { 104: [-113, 44.27, 245, 0], 102: [120, 44.27, 274, 0] };
const MINDS = { [OTSU]: 'choose', 104: 'roam', 102: 'roam' };
const ALONE = { places: { 101: [-300, 2, -1500, 3.1], [OTSU]: [-227, 2, -930, 0], ...ABOUT }, minds: MINDS };

const MEASURED = {
  'it comes to somebody who only stands there': {
    set: ALONE,
    steps: 900,
    states: {
      101: [[1, 1, 1], [300, 16, 42], [402, 14, 43]],
      106: [
        [1, 1, 1], [3, 3, 15], [33, 1, 1], [40, 3, 10], [100, 1, 1], [102, 5, 23], [155, 1, 1], [160, 5, 20], [213, 1, 1], [215, 5, 20],
        [268, 1, 1], [273, 13, 61], [371, 1, 1], [374, 5, 20], [427, 1, 1], [431, 3, 15], [432, 1, 1], [435, 3, 15], [449, 1, 1],
        [453, 5, 23], [506, 1, 1], [510, 3, 15], [610, 1, 1], [807, 13, 60],
      ],
      104: [[1, 1, 1]],
      102: [[1, 1, 1], [301, 3, 15], [507, 1, 1], [603, 3, 15], [650, 1, 1]],
    },
    hp: { 101: [[1, 100], [299, 92]], 106: [[1, 140]] },
    said: [[301, 144, 3]], // Rei, when Eva 01 flies
    places: {
      100: { 101: [-300, -1500], 106: [-354.2, -1270.9] },
      300: { 106: [-338.9, -1386.5] },
      600: { 101: [-167.3, -1759.3], 106: [-364.9, -1539.3], 102: [-275.2, -986.7] },
      900: { 106: [-343.4, -1675.1], 102: [-232.9, -680.2] },
    },
  },
  'a kick takes its mask off, and then it fights in another way': {
    set: { places: { ...ALONE.places, [OTSU]: [-295, 2, -1395, 0] }, minds: MINDS, hp: { [OTSU]: 45 }, row: 7078 },
    input: '5 cross',
    steps: 900,
    states: {
      101: [[1, 1, 1], [5, 13, 61], [52, 1, 1], [365, 16, 40], [432, 1, 1], [457, 16, 41], [527, 1, 1], [849, 16, 40]],
      106: [
        [1, 1, 1], [7, 13, 63], [39, 16, 40], [114, 1, 2], [117, 5, 23], [170, 1, 2], [174, 3, 15], [257, 1, 2], [270, 5, 20], [323, 1, 2],
        [331, 13, 63], [524, 1, 2], [526, 5, 20], [579, 1, 2], [584, 5, 23], [637, 1, 2], [641, 5, 20], [694, 1, 2], [698, 5, 23],
        [751, 1, 2], [755, 5, 20], [808, 1, 2], [815, 13, 63],
      ],
      104: [[1, 1, 1], [301, 3, 15], [431, 1, 1]],
      102: [[1, 1, 1], [601, 3, 15], [734, 1, 1]],
    },
    hp: { 101: [[1, 100], [364, 97], [417, 94], [456, 89], [848, 86]], 106: [[1, 45], [38, 41]] },
    said: [],
    places: {
      38: { 337: [-279, -1356] },
      60: { 337: [-275, -1271] },
      100: { 101: [-304.4, -1512.5], 106: [-292.4, -1393.1], 337: [-268, -1130] },
      300: { 106: [-239.2, -1411.7] },
      600: { 101: [-405.8, -1669.3], 106: [-326, -1579.4], 104: [-202, -878.7] },
      900: { 101: [-409.2, -1673.1], 106: [-329.2, -1583.6], 102: [-86.2, -845.9] },
    },
  },
  'three blows of the player at Rei': {
    set: { places: { ...ALONE.places, [OTSU]: [-290, 2, -900, 0], 104: [-295, 2, -1370, 0] }, minds: MINDS },
    input: Array.from({ length: 14 }, (_, i) => `${5 + i * 14} square`).join('\n'),
    steps: 400,
    states: {
      101: [[1, 1, 1], [5, 13, 60], [159, 1, 1], [173, 13, 60], [218, 1, 1]],
      106: [
        [1, 1, 1], [3, 3, 15], [26, 1, 1], [33, 3, 10], [93, 1, 1], [98, 13, 60], [257, 1, 1], [261, 5, 23], [314, 1, 1], [319, 5, 20],
        [372, 1, 1], [376, 13, 62],
      ],
      104: [[1, 1, 1], [37, 16, 40], [112, 1, 1], [113, 5, 23], [166, 1, 1], [305, 3, 15], [346, 1, 1]],
      102: [[1, 1, 1], [301, 3, 10]],
    },
    hp: { 101: [[1, 100]], 104: [[1, 100]] },
    said: [[90, 140, 3]],
    places: {
      100: { 101: [-301.6, -1485.8], 106: [-362.1, -1229], 104: [-295.3, -1364] },
      400: { 106: [-337.1, -1372.2], 104: [-60.9, -1426.4], 102: [12.4, -21] },
    },
  },
};

for (const [what, { set, input = '', steps, states, hp, said, places }] of Object.entries(MEASURED)) {
  test(`as in the original, step for step: ${what}`, () => {
    const game = arrange(19, set);
    const { arena, battle: { speech } } = game;
    const spoken = [];
    let now = 1;
    const { say } = speech;
    speech.say = function told(what) { spoken.push([now, what.voice, what.speaker]); return say.call(this, what); };
    const one = (n) => arena.find(Number(n), -1) ?? maskOf(arena);
    const notes = [
      ...Object.keys(states).map((n) => ['state', n, changesOf(() => [one(n).state, one(n).slot])]),
      ...Object.keys(hp).map((n) => ['hp', n, changesOf(() => [one(n).hp])]),
    ];
    game.run(input, steps, (t) => {
      now = t + 1;
      for (const [, , changes] of notes) changes.note(t);
      for (const [n, wanted] of Object.entries(places[t] ?? {})) {
        [0, 2].forEach((axis, i) => near(one(n).position[axis], wanted[i], 3, `step ${t}, ${n}`));
      }
    });
    for (const [kind, n, { found }] of notes) assert.deepEqual(found, (kind === 'hp' ? hp : states)[n], `${kind} of ${n}`);
    assert.deepEqual(spoken, said);
  });
}
