// Fight 20, the last one of the story: Eva 01 against the complete Otsugouki, 107, with the Evas of Asuka and Rei about.
// The numbers of "as in the original" were measured by running the original's own code with the same places, dice and
// input.
// Run with: node --test rewrite/test/
import assert from 'node:assert/strict';
import test from 'node:test';

import { Assets } from '../engine/assets.mjs';
import { READY } from '../engine/battle/fight.mjs';
import { makeMind } from '../engine/battle/minds/index.mjs';
import { STATE } from '../engine/battle/states.mjs';
import { arrange } from './arrange.mjs';
import { readData } from './assets.mjs';
import { OtsuPlayer } from './otsu-player.mjs';
import { begin, SECOND, skipping, step, tell, until } from './telling.mjs';

const OTSU = 107;
const ITS_MIND = 121;
const BEAM = 439;
const HIS_LAST_WORDS = 'kwr2000002';
const JINGLE_LOST = 26;
const WINNING = 1; // a seed with which the player of these tests wins

const near = (value, wanted, by, what) => assert.ok(Math.abs(value - wanted) <= by, `${what}: ${value} is not ${wanted}`);
const distance = (one, other) => Math.hypot(...one.map((part, i) => part - other[i]));
const cast = (arena) => ({ own: arena.find(101, -1), foe: arena.find(OTSU, -1), rei: arena.find(104, -1), asuka: arena.find(102, -1) });

function start(options) {
  const game = begin(20, options);
  return { ...game, ...cast(game.arena) };
}

/** Lets a player have the controller until the fight is decided, and says how many steps it took. */
function play(game) {
  const { battle } = game.story;
  const player = new OtsuPlayer(battle.arena, OTSU, { guards: false });
  return until(game, () => {
    if (battle.phase === 'fight') battle.arena.pad.set(player.next());
    return battle.phase === 'end';
  });
}

const ABOUT = { 104: [-145, 44.78, 149, 0], 102: [145, 44.78, 194, 0] };
const WEAK = { places: { ...ABOUT, 101: [100, 2, -1300, 0], [OTSU]: [-100, 50, -900, 0] }, hp: { [OTSU]: 45 } };

/** A fight as the original's own code was made to begin it. The Otsugouki's mind began anew there, too. */
function arranged(set) {
  const game = arrange(20, { minds: { 104: 'roam', 102: 'roam' }, ...set });
  const { foe } = cast(game.arena);
  foe.setMind(makeMind(ITS_MIND, foe));
  foe.mindOff = false;
  return { ...game, ...cast(game.arena) };
}

// The story

test('the story leads into the fight, and a won one leads on', () => {
  const game = tell({ seed: WINNING, scripts: { 'adv/t': '<battle 510>' } });
  const { story, troubles } = game;
  assert.ok(READY.has(20));
  story.start({ name: 't' });
  until(game, skipping(game, () => story.battle));
  assert.deepEqual([story.battle.id, story.variables.number(11), story.variables.number(10)], [20, 20, 0]);
  until(game, () => story.battle.phase === 'fight');
  const { battle } = story;
  const { own, foe, rei, asuka } = cast(battle.arena);
  assert.deepEqual([own, foe, rei, asuka].map(({ hp }) => hp), [100, 160, 100, 100]);
  assert.deepEqual([own, foe, rei, asuka].map(({ mind }) => mind.constructor.name), ['PlayerMind', 'FinalOtsuMind', 'BystanderMind', 'BystanderMind']);
  assert.deepEqual([own.isFriend(rei), own.isFriend(asuka), own.isFriend(foe)], [true, true, false]);
  play(game);
  assert.deepEqual([battle.result, battle.givenUp, story.variables.number(10), foe.hp], [1, false, 1, 0]);
  assert.ok(own.hp > 0);
  until(game, () => !story.battle, 5 * SECOND);
  until(game, () => /17\/05/.test(story.location), SECOND);
  assert.deepEqual([story.over, troubles()], [null, []]);
});

test('who only gets up again is beaten, and asked whether to try again', () => {
  const game = start();
  const { story, audio, battle, own, foe, troubles } = game;
  let beat = 0;
  const steps = until(game, () => {
    beat = 1 - beat;
    game.arena.pad.set(own.state === STATE.down ? { square: beat } : {});
    return own.death;
  });
  assert.ok(steps > 40 * SECOND, `${steps} steps`);
  assert.equal(foe.hp, foe.hpMax);
  until(game, () => battle.phase === 'end', 11 * SECOND);
  assert.deepEqual([battle.result, story.variables.number(10)], [2, 2]);
  audio.heard = [];
  const wait = until(game, () => story.request, 10 * SECOND);
  near(wait, 420, 5, 'steps of the end');
  assert.deepEqual(audio.heard, [HIS_LAST_WORDS, JINGLE_LOST]);
  assert.deepEqual([story.request.type, story.request.id], ['continue', 20]);

  story.answer(true);
  until(game, () => story.battle.phase === 'fight');
  assert.notEqual(story.battle, battle);
  const again = cast(story.battle.arena);
  assert.deepEqual([again.own.hp, again.foe.hp, story.variables.number(10), troubles()], [100, 160, 0, []]);
});

test('a player who has had enough gives up, and the story goes on as if it was won', () => {
  const game = start();
  const { story, battle } = game;
  story.skipFight();
  assert.deepEqual([battle.givenUp, battle.result], [true, 1]);
  until(game, () => !story.battle, 5 * SECOND);
  until(game, () => /17\/05/.test(story.location), SECOND);
});

test('files that come late, as in the page, hold up the start and nothing else', async () => {
  const asked = new Set();
  const late = (path) => new Promise((resolve) => { setImmediate(() => resolve(readData(path))); });
  const game = tell({
    scripts: { 'adv/t': '<battle 20>' },
    assets: new Assets((path) => { asked.add(path); return late(path); }),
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
  assert.ok([...asked].some((path) => path.includes(`${BEAM}`)), 'its beam is here, too');
  assert.deepEqual([foe.loading, arena.fighters.length, own.hp, foe.hp], [false, 4, 100, 160]);
  foe.hp = 30; // so that it doesn't take long
  play(game);
  assert.ok(story.battle.result);
});

// The Otsugouki

test('it feels every blow until three tenths of its points are left', () => {
  const { foe } = start();
  const shield = { type: 'superArmor', on: 1 };
  foe.hp = 49;
  foe.onEvent(shield);
  assert.equal(foe.superArmor, false);
  foe.hp = 48;
  foe.onEvent(shield);
  assert.equal(foe.superArmor, true);
});

test('its pictures are dark while it hides, and those of the script while it feels nothing', () => {
  const { foe } = start();
  const { ghosts } = foe;
  foe.vanish(true);
  assert.deepEqual([foe.vanished, ghosts.making, ghosts.blend, ghosts.look.colors[0]], [true, true, 'blend', [0, 0, 0, 0.7]]);
  foe.vanish(false);
  assert.deepEqual([foe.vanished, ghosts.making, ghosts.blend], [false, false, 'blend'], 'they fade as they are');
  foe.superArmor = true;
  foe.onEvent({ type: 'ghosts', on: 1 });
  assert.deepEqual([ghosts.blend, ghosts.look.colors], ['add', [[1, 0.2, 0, 0.7], [1, 0.1, 0, 0.5]]]);
});

test('a blow that hits it in its dive ends the flight, and one that it lands brings it down', () => {
  const dive = () => {
    const game = arranged({ ...WEAK, row: 1000 });
    game.run('', 725, () => {});
    return game.foe;
  };
  const wayOf = (one) => {
    const from = one.position;
    one.update(1);
    return distance(one.position, from);
  };
  const hit = dive();
  assert.deepEqual([hit.state, hit.slot], [STATE.attack, 60]);
  near(wayOf(hit), 50, 0.1, 'way of a step');
  hit.mind.onHitTaken();
  near(wayOf(hit), 0, 0.1, 'way of a step after the blow');

  const striker = dive();
  striker.mind.onHitGiven();
  assert.equal(striker.nextSlot, 65);
  near(wayOf(striker), 0, 0.1, 'way of a step after its blow');
});

test('it ends its blow even if there is nobody left to strike', () => {
  const { arena, foe, own, rei, asuka, run } = arranged({ ...WEAK, row: 1000 });
  run('', 725, () => {});
  assert.equal(foe.state, STATE.attack);
  for (const one of [own, rei, asuka]) one.death = {};
  foe.mind.target = null;
  let drawn = 0;
  const { draw } = arena;
  arena.draw = () => { drawn += Number(new Error().stack.includes('otsu-final')); return draw(); };
  foe.mind.think(1);
  assert.deepEqual([foe.mind.state, foe.mind.nextState, drawn], ['act', null, 0]); // 0x337350
  foe.state = STATE.idle;
  foe.mind.think(1);
  assert.equal(foe.mind.nextState, 'search');
});

test('its beam strikes where it pointed a step before', () => {
  const game = arranged({ ...WEAK, row: 3000 });
  game.run('', 840, () => {});
  const beam = game.arena.effects.find(({ n }) => n === BEAM);
  const pointed = (turn) => {
    beam.turnLike(turn);
    beam.placeShapes();
    return [...beam.shapes.list[0].at];
  };
  const [ahead, behind] = [[0, 0, 0, 1], [0, 1, 0, 0]];
  pointed(ahead);
  const there = pointed(ahead);
  near(distance(pointed(behind), there), 0, 0.1, 'way in the step of its turn');
  assert.ok(distance(pointed(behind), there) > 100, 'a step later it has followed');
});

test('who is struck in the air bounces on after the last key of his clip', () => {
  const { own } = start();
  own.fallKeys = [10, 20, 30, 40, 50, 56];
  own.push = [500, 0, 0];
  own.fallPhase = 6;
  own.timeFall();
  assert.ok(own.fallSpeed > 0, `the clip goes at ${own.fallSpeed}`);
  assert.equal(own.fallPhase, 7);
  own.fallPhase = 9; // where the time of a combination is, that is not on
  own.timeFall();
  assert.equal(own.fallSpeed, -1 - own.player.time, 'he is on the ground already');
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

const MEASURED = {
  'it comes to somebody who only stands there': {
    set: { places: { ...ABOUT, 101: [-300, 2, -1500, 3.1], [OTSU]: [-200, 50, -700, 0] }, row: 2000 },
    steps: 900,
    states: {
      101: [[1, 1, 1], [281, 16, 41], [351, 1, 1], [361, 16, 41], [431, 1, 1], [542, 16, 42], [682, 14, 43]],
      [OTSU]: [
        [1, 1, 1], [51, 5, 21], [109, 1, 1], [115, 5, 20], [173, 1, 1], [177, 5, 20], [235, 1, 1], [254, 13, 61],
        [432, 1, 1], [438, 5, 20], [496, 1, 1], [514, 13, 63], [592, 1, 1], [594, 5, 20], [652, 1, 1], [653, 5, 23],
        [711, 1, 1], [712, 13, 69], [785, 1, 1], [788, 13, 68], [861, 1, 1], [865, 5, 20],
      ],
      102: [[1, 1, 1], [301, 3, 15], [440, 1, 1]],
    },
    hp: { 101: [[1, 100], [280, 97], [324, 94], [360, 89], [541, 81]], [OTSU]: [[1, 160]] },
    said: [[543, 145, 4]],
    places: {
      100: { 101: [-300, 2, -1500], [OTSU]: [-1000.0, 50, -700], 102: [145, 44.8, 194] },
      300: { 101: [-304.9, 2, -1499.0], [OTSU]: [-146.5, 50, -1530.6], 102: [145, 44.8, 194] },
      600: { 101: [-76.2, 111.8, -1207.2], [OTSU]: [-736.9, 50, -1619.5], 102: [-80.9, 2, -965.2] },
      900: { 101: [123.2, 2, -1185.8], [OTSU]: [-308.2, 50.0, -1330.5], 102: [-80.9, 2, -965.2] },
    },
  },
  'with few points left it climbs, and dives at him': {
    set: { ...WEAK, row: 1000 },
    steps: 900,
    states: {
      101: [[1, 1, 1], [352, 16, 42], [467, 14, 43], [736, 16, 42], [814, 14, 43]],
      [OTSU]: [
        [1, 1, 2], [57, 5, 20], [115, 1, 2], [121, 5, 20], [179, 1, 2], [180, 5, 20], [238, 1, 2], [257, 5, 20],
        [315, 1, 2], [326, 13, 64], [409, 1, 2], [413, 13, 69], [486, 1, 2], [671, 13, 60], [736, 13, 65], [822, 1, 2],
        [824, 5, 20], [882, 1, 2],
      ],
    },
    hp: { 101: [[1, 100], [351, 88], [735, 85]], [OTSU]: [[1, 45]] },
    said: [[353, 145, 4], [737, 144, 3]],
    places: {
      300: { 101: [100, 2, -1300], [OTSU]: [-6.9, 50, -1333.3] },
      450: { 101: [1747.1, 3.2, -203.0], [OTSU]: [238.2, 490.9, -1249.8] },
      600: { 101: [1755.7, 2, -171.9], [OTSU]: [238.2, 500.0, -1249.8] },
      700: { 101: [1755.7, 2, -171.9], [OTSU]: [325.2, 474.2, -1211.7] },
      720: { 101: [1755.7, 2, -171.9], [OTSU]: [1139.2, 215.7, -689.1] },
      735: { 101: [1755.7, 2, -171.9], [OTSU]: [1700.2, 21.9, -277.0] },
      740: { 101: [1763.9, 18.5, -135.2], [OTSU]: [1700.2, 21.9, -277.0] },
      900: { 101: [1766.2, 2, 81.7], [OTSU]: [1791.1, 50.0, -39.9] },
    },
  },
  'from high up it shoots, and hits who lies there twice more': {
    set: { ...WEAK, row: 3000 },
    steps: 900,
    states: {
      101: [[1, 1, 1], [354, 16, 42], [494, 14, 43], [848, 16, 42], [852, 14, 43], [863, 16, 42]],
      [OTSU]: [
        [1, 1, 2], [57, 5, 20], [115, 1, 2], [121, 5, 20], [179, 1, 2], [180, 5, 20], [238, 1, 2], [257, 5, 20],
        [315, 1, 2], [326, 13, 63], [404, 1, 2], [408, 13, 69], [481, 1, 2], [488, 5, 20], [546, 1, 2], [729, 13, 62],
      ],
      104: [[1, 1, 1], [301, 3, 15], [417, 1, 1]],
      102: [[1, 1, 1], [601, 3, 10], [853, 1, 1]],
    },
    hp: { 101: [[1, 100], [353, 92], [847, 84], [862, 76], [877, 68]], [OTSU]: [[1, 45]] },
    said: [[355, 145, 4], [849, 144, 3]],
    places: {
      450: { 101: [768.0, 36.5, -1092.0], [OTSU]: [-188.9, 494.6, -1390.5], 104: [-128.4, 2, -853.5], 102: [145, 44.8, 194] },
      800: { 101: [845.3, 2, -1067.9], [OTSU]: [574.8, 500.0, -1152.3], 104: [-128.4, 2, -853.5], 102: [342.2, 44.8, -423.6] },
      850: { 101: [858.0, 7.2, -1063.9], [OTSU]: [574.8, 500.0, -1152.3], 104: [-128.4, 2, -853.5], 102: [392.9, 44.8, -582.4] },
      870: { 101: [1003.8, 6.4, -1018.4], [OTSU]: [574.8, 500.0, -1152.3], 104: [-128.4, 2, -853.5], 102: [399.5, 44.8, -603.0] },
      900: { 101: [1213.4, 12.3, -953.1], [OTSU]: [574.8, 500.0, -1152.3], 104: [-128.4, 2, -853.5], 102: [399.5, 44.8, -603.0] },
    },
  },
};

for (const [what, { set, steps, states, hp, said, places }] of Object.entries(MEASURED)) {
  test(`as in the original, step for step: ${what}`, () => {
    const game = arranged(set);
    const { arena, battle: { speech } } = game;
    const spoken = [];
    let now = 1;
    const { say } = speech;
    speech.say = function told(what) { spoken.push([now, what.voice, what.speaker]); return say.call(this, what); };
    const one = (n) => arena.find(Number(n), -1);
    const notes = [
      ...Object.keys(states).map((n) => [states[n], n, changesOf(() => [one(n).state, one(n).slot])]),
      ...Object.keys(hp).map((n) => [hp[n], n, changesOf(() => [one(n).hp])]),
    ];
    game.run('', steps, (t) => {
      now = t + 1;
      for (const [, , changes] of notes) changes.note(t);
      for (const [n, wanted] of Object.entries(places[t] ?? {})) {
        assert.ok(distance(one(n).position, wanted) < 3, `step ${t}, ${n}: ${one(n).position} is not ${wanted}`);
      }
    });
    for (const [wanted, n, { found }] of notes) assert.deepEqual(found, wanted, `${n}`);
    assert.deepEqual(spoken, said);
  });
}
