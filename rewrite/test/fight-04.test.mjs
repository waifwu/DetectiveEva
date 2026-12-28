// Fight 4, from the story in chapter 2: Shinji plays the cello, and each note that he leans the bow for makes the sound
// angel easier to see. Once it is solid Eva 00 can hit it, but it strikes back, at him too.
// The numbers of "as in the original" were measured by running the original's own code with the same places, dice, input
// and music.
// Run with: node --test rewrite/test/
import assert from 'node:assert/strict';
import test from 'node:test';

import { Assets } from '../engine/assets.mjs';
import { READY } from '../engine/battle/fight.mjs';
import { makeMind } from '../engine/battle/minds/index.mjs';
import { turnOfYaw } from '../engine/battle/turns.mjs';
import { Keys, modeOf } from '../web/pad-keys.mjs';
import { glossOf } from '../web/windows/hud/glosses.mjs';
import { readData } from './assets.mjs';
import { leanFor, playCello, walkTo } from './cello-player.mjs';
import { begin, SECOND, skipping, step, tell, until } from './telling.mjs';

const TUNE = 3026; // steps
const HER_LAST_WORDS = 'rei2001059';
const JINGLE_LOST = 26;
const near = (value, wanted, by, what) => assert.ok(Math.abs(value - wanted) <= by, `${what}: ${value} is not ${wanted}`);

/** The fight once the help text is gone and the music plays, with those who take part. */
function start(options) {
  const game = begin(4, options);
  hearMusic(game);
  const [own, rei, angel] = [6, 104, 214].map((n) => game.arena.find(n, -1));
  return { ...game, own, rei, angel, music: game.battle.music };
}

function hearMusic(game) {
  const { battle } = game.story;
  let beat = 0;
  until(game, () => {
    beat = (beat + 1) % 10;
    battle.arena.pad.set({ circle: Number(battle.frozen && beat < 2) });
    return game.audio.musicPosition() >= 0;
  }, 20 * SECOND);
  battle.arena.pad.set({});
}

function appear(angel) {
  angel.points = 1;
  angel.shown = 0.49;
}

// The story

test('chapter 2 leads into the fight, and eleven hits on the angel while he plays lead on in the story', () => {
  const game = tell({ scripts: { 'adv/t': '<battle 4>' } }); // the end of 05/12
  const { story, audio, troubles } = game;
  assert.ok(READY.has(4));
  story.start({ name: 't' });
  until(game, skipping(game, () => story.battle?.phase === 'fight'));
  const { battle } = story;
  const [own, rei, angel] = [6, 104, 214].map((n) => battle.arena.find(n, -1));
  assert.deepEqual([own, rei, angel].map(({ mind }) => mind.constructor.name), ['CellistMind', 'MusicReiMind', 'MusicAngelMind']);
  assert.deepEqual([own.hp, rei.hp, angel.hp, angel.dissolved, battle.arena.player], [3, 100, 20, true, own]);
  hearMusic(game);
  const steps = playCello(game, step, () => battle.phase !== 'fight');
  assert.ok(steps > 30 * SECOND && steps < 70 * SECOND, `${steps} steps`);
  assert.deepEqual([battle.result, battle.givenUp, story.variables.number(10), angel.hp], [1, false, 1, 9]);
  until(game, skipping(game, () => !story.battle));
  assert.equal(audio.musicPosition(), -1, 'the tune ends with the fight');
  assert.deepEqual([story.variables.number(10), story.over, troubles()], [1, null, []]);
});

test('the script after the fight is 05/13, and the numbers are those of a win', () => {
  const game = tell({ scripts: { 'adv/05/12': '<battle 4>' } });
  const { story } = game;
  story.start({ name: '05/12' });
  until(game, skipping(game, () => story.battle?.phase === 'fight'));
  hearMusic(game);
  playCello(game, step, () => story.battle.phase !== 'fight');
  until(game, skipping(game, () => story.location.startsWith('adv/05/13')));
  assert.deepEqual([story.battle, story.variables.number(10), story.variables.number(11)], [null, 1, 4]);
});

test('three blows of the solid angel are too much for him, and the fight is offered again', () => {
  const game = start({ seed: 1 });
  const { story, audio, battle, arena, own, angel, troubles } = game;
  playCello(game, step, () => !angel.dissolved);
  const points = [];
  playCello(game, step, () => {
    if (own.hp !== points.at(-1)) points.push(own.hp);
    return battle.phase !== 'fight';
  }, { walk: () => walkTo(arena, angel) });
  assert.deepEqual([points, battle.result, story.variables.number(10)], [[3, 2, 1, 0], 2, 2]);
  assert.ok(angel.hp > 9);
  audio.heard = [];
  until(game, () => story.request, 12 * SECOND);
  assert.deepEqual(audio.heard, [HER_LAST_WORDS, JINGLE_LOST]);
  assert.deepEqual([story.request.type, story.request.id], ['continue', 4]);
  story.answer(true);
  until(game, () => story.battle.phase === 'fight');
  const again = story.battle.arena;
  assert.deepEqual([6, 104, 214].map((n) => again.find(n, -1).hp), [3, 100, 20]);
  assert.deepEqual([again.find(214, -1).points, story.variables.number(10), troubles()], [0, 0, []]);
});

test('a player who has had enough gives up, and the story goes on', () => {
  const game = start();
  const { story, battle, audio } = game;
  story.skipFight();
  assert.deepEqual([battle.givenUp, battle.result], [true, 1]);
  until(game, skipping(game, () => !story.battle));
  assert.equal(audio.musicPosition(), -1);
});

test('files that come late, as in the page, hold up the start and nothing else', async () => {
  const game = tell({
    scripts: { 'adv/t': '<battle 4>' },
    assets: new Assets((path) => new Promise((resolve) => { setImmediate(() => resolve(readData(path))); })),
  });
  const { story, audio } = game;
  story.start({ name: 't' });
  for (let steps = 0; audio.musicPosition() < 0; steps += 1) {
    assert.ok(steps < 60 * SECOND, `waits in vain at ${story.location}`);
    if (story.battle) story.battle.arena.pad.set({ circle: Number(story.battle.frozen && steps % 10 < 2) });
    step(game);
    await new Promise(setImmediate);
  }
  const { arena, music } = story.battle;
  assert.deepEqual([6, 104, 214].map((n) => arena.find(n, -1).hp), [3, 100, 20]);
  assert.equal(music.notes.filter(({ lever }) => lever).length, 42);
  appear(arena.find(214, -1));
  playCello(game, step, () => story.battle.phase !== 'fight');
  assert.equal(story.battle.result, 1);
});

// The clock

/** Those that can be seen and have not reached the ring. */
const placesOf = ({ arrows }) => arrows.map(({ lever, x }) => [lever, Math.round(x)]).filter(([, x]) => x > -320 && x < 265);

test('the arrows stand where the music that is heard has got to: later, still, back at the beginning', () => {
  const game = start();
  const { audio, music, battle } = game;
  const at = new Map();
  until(game, () => {
    at.set(audio.musicPosition() - 1, placesOf(music)); // as the last step has left them
    return audio.musicPosition() === 900;
  });
  let place = 600; // it had to start anew, a little further back
  audio.musicPosition = () => place;
  for (let i = 0; i < 4; i += 1) step(game);
  assert.ok(at.get(600).length > 4);
  assert.deepEqual(placesOf(music), at.get(600));
  for (let i = 0; i < SECOND; i += 1) step(game);
  assert.deepEqual(placesOf(music), at.get(600), 'it stutters, and nothing goes on');
  place = -1; // and begins again
  for (let i = 0; i < 10; i += 1) step(game);
  assert.deepEqual(placesOf(music), at.get(600));
  for (place = 0; place < 700; place += 1) step(game);
  assert.deepEqual(placesOf(music), at.get(699));
  assert.equal(battle.phase, 'fight');
});

test('the tune goes round, and so do the arrows', () => {
  const game = start();
  const { audio, music, angel } = game;
  angel.mindOff = true;
  const seen = [[], []];
  let round = 0;
  let before = 0;
  until(game, () => {
    const now = audio.musicPosition();
    if (now < before) round += 1;
    before = now;
    const judged = music.arrows.find(({ isJudged, left, x }) => isJudged && left < 0 && x < 283);
    if (judged && seen[round] && seen[round].at(-1) !== judged.start) seen[round].push(judged.start);
    return round === 2;
  }, 3 * TUNE);
  assert.equal(seen[0].length, 42);
  assert.deepEqual(seen[1], seen[0]);
});

test('where nothing can be heard the steps are the clock, and the fight can be won just the same', () => {
  for (const deaf of [() => null, undefined]) {
    const game = begin(4);
    const { battle, arena, audio } = game;
    audio.musicPosition = deaf;
    audio.effect = undefined;
    let beat = 0;
    until(game, () => {
      beat = (beat + 1) % 10;
      arena.pad.set({ circle: Number(battle.frozen && beat < 2) });
      return battle.music.arrows.length;
    }, 20 * SECOND);
    playCello(game, step, () => battle.phase !== 'fight');
    assert.equal(battle.result, 1);
  }
});

test('the pause holds the music and the arrows, and both go on together', () => {
  const game = start();
  const { audio, battle, music } = game;
  until(game, () => audio.musicPosition() === 500);
  const before = placesOf(music);
  battle.pause();
  for (let i = 0; i < 100; i += 1) step(game);
  assert.deepEqual([audio.musicPosition(), placesOf(music)], [500, before]);
  battle.resume();
  step(game);
  step(game);
  near(audio.musicPosition(), 502, 1, 'the music');
  near(placesOf(music)[0][1] - before[0][1], 2 * 2.24, 3, 'the first arrow');
});

// The notes

test('note for note as in the original: how each is judged, which sound it has, and what the angel makes of it', () => {
  const HOWS = ['great', 'great', 'good', 'great', 'bad', 'good', 'great', 'none']; // each for 150 steps of the music
  const NOTES = [ // place in the music, sound, points of the angel
    [317, 2002, 0.0298], [397, 2001, 0.0465], [437, 2002, 0.0698], [477, 2003, 0.1132], [557, 2004, 0.1498], [597, 2005, 0.1932],
    [757, 2001, 0.0298], [797, 2004, 0.0532], [877, 2003, 0.0698], [957, 2002, 0.1065], [1037, 2001, 0.1432],
  ];
  const WORDS = [ // the judgements that are read, from one change to the next
    [318, '1'], [389, ''], [398, '1'], [438, '11'], [469, '1'], [478, '12'], [509, '2'], [549, ''], [558, '2'], [598, '22'], [629, '2'],
    [638, '23'], [669, '3'], [678, '33'], [709, '3'], [718, '33'], [749, '3'], [758, '31'], [789, '1'], [798, '11'], [829, '1'], [869, ''],
    [878, '1'], [949, ''], [958, '2'], [1029, ''], [1038, '2'], [1078, '24'],
  ];
  const game = start();
  const { audio, music, arena, angel } = game;
  const notes = [];
  const words = [];
  let last = '';
  audio.effect = ({ n }) => {
    notes.push([audio.musicPosition(), n]);
    return { stop() {}, dieAway() {} };
  };
  while (audio.musicPosition() <= 1078) {
    const place = audio.musicPosition();
    arena.pad.set({ rx: leanFor(music, HOWS[Math.floor(place / 150) % HOWS.length]) });
    const { length } = notes;
    game.story.update();
    if (notes.length > length) notes.at(-1).push(Number(angel.points.toFixed(4)));
    const now = music.words.map(({ judgement }) => judgement).join('');
    if (now !== last) words.push([place, now]);
    last = now;
    audio.now += 1;
  }
  assert.deepEqual([notes, words], [NOTES, WORDS]);
});

test('the angel comes into sight by a thousandth in every step, and turns solid by a tenth, in the numbers of the original', () => {
  const game = start();
  const { angel } = game;
  angel.points = 1;
  angel.shown = 0;
  angel.update(1);
  assert.equal(angel.shown, Math.fround(0.001)); // 0x3a83126f at 0x31cdd0
  angel.shown = 0.5; // it is changing now
  assert.equal(until(game, () => !angel.dissolved), 10);
});

test('solid before its first walk is over, the angel knows nobody yet and turns to nobody', () => {
  const game = start();
  const { angel } = game;
  angel.setMind(makeMind(106, angel));
  angel.mindOff = false;
  appear(angel);
  until(game, () => angel.mind.state === 'solid');
  assert.equal(angel.mind.target ?? null, null);
  assert.equal(angel.mind.walks, false);
  const { yaw } = angel;
  assert.ok(Math.abs(yaw) > 0.3, `${yaw}`);
  assert.ok(until(game, () => angel.mind.walks) > 1);
  near(angel.yaw, yaw, 1e-6, 'its turn'); // it turned to the north of the place, 10 degrees a step
});

test('it counts where the bow is when the arrow comes into the ring: far, a little, the other way, or nowhere', () => {
  const [GOOD, GREAT, BAD, MISSED] = [1, 2, 3, 4];
  const CASES = [[-1, 1, GREAT], [-0.6, 1, GOOD], [0.6, 1, BAD], [0.3, 1, MISSED], [0.31, 4, GOOD], [0.9, 4, BAD], [0.91, 4, GREAT]]; // 0.9 is no way at all
  for (const [lean, lever, judgement] of CASES) {
    const game = start();
    const { arena, music, angel, audio } = game;
    music.notes = [{ lever, sound: 1, frames: 30, start: SECOND }];
    const heard = [];
    angel.hear = (value) => heard.push(value);
    until(game, () => {
      const [arrow] = music.arrows;
      arena.pad.set({ rx: arrow?.x > 240 && arrow.x < 285 ? lean : 0 });
      return audio.musicPosition() > SECOND + 20;
    });
    assert.deepEqual(heard, [judgement], `leans ${lean} for ${lever}`);
  }
});

test('the big text tells in English what to do, and its keys play every arrow greatly', () => {
  const game = begin(4);
  const { battle, story } = game;
  until(game, () => battle.frozen, 10 * SECOND);
  const { lines } = battle.talk.centre;
  assert.equal(lines[0], story.lines[139].split('/')[0]);
  assert.match(glossOf(lines, 4, 'keys'), /^Be early: hold the key .*Green: S left, K right\. Orange: A left, L right\. Enter goes on$/);
  assert.match(glossOf(lines, 4, 'touch'), /button.*ring\. A tap goes on$/);
  assert.match(glossOf(lines, 4, 'gamepad'), /right stick.*a little for green, far for orange/);
  ['KeyA', 'KeyS', 'KeyK', 'KeyL'].forEach((code, i) => {
    const keys = new Keys();
    keys.mode = modeOf(battle);
    keys.press(code);
    assert.equal(keys.read().rx, leanFor({ arrows: [{ lever: i + 1, x: 0 }] }));
  });
});

// The duel

// Each blow pushes the two a little, and after many of them they stand some cm apart from the original's: from then on a
// blow may come a step sooner or later. `steps` is how long the numbers hold.
const DUELS = [{
  what: 'she comes from behind', steps: 1094, places: { 104: [150, 2, -300, 0], 214: [250, 2, -60, 0] },
  reiPoints: [[1, 100], [179, 99], [373, 98], [568, 97], [767, 96], [961, 95]],
  angelPoints: [[1, 20], [55, 19], [105, 18], [249, 17], [300, 16], [444, 15], [494, 14], [643, 13], [693, 12], [837, 11], [888, 10], [1032, 9]],
  angelStates: [[1, 1, 1], [2, 3, 10], [19, 1, 1], [20, 3, 10], [56, 16, 40], [114, 1, 1], [115, 13, 60], [223, 1, 1], [250, 16, 40], [308, 1, 1], [309, 13, 60]],
  at: { 200: [[182.7, -254.3], [197.3, -116.8]], 600: [[182.1, -260.8], [198, -108.8]], 1000: [[183.5, -247.8], [198.9, -100.8]] },
}, {
  what: 'it strikes her down first', steps: 660, places: { 6: [0, 2, 0, 0], 214: [60, 2, -60, 0] },
  reiPoints: [[1, 100], [235, 90], [603, 89]],
  angelPoints: [[1, 20], [111, 19], [169, 18], [219, 17], [479, 16], [529, 15]],
  angelStates: [[1, 1, 1], [2, 3, 10], [19, 1, 1], [20, 3, 10], [112, 16, 40], [170, 1, 1], [171, 13, 60], [220, 16, 40], [278, 1, 1], [279, 13, 60]],
  at: { 200: [[53.5, -271.7], [-78.5, -300.9]], 600: [[36.9, -277.7], [-99.1, -305.2]] },
}];

/** The program's shared numbers from there on (0x48a07c). */
function rowFrom(x) {
  return () => {
    x = (Math.imul(x, 0x19660d) + 0x3c6ef35f) >>> 0;
    return x;
  };
}

for (const { what, steps, places, at, reiPoints, angelPoints, angelStates } of DUELS) {
  test(`step for step as in the original: ${what}`, () => {
    const game = start({ seed: 1 });
    const { arena, own, rei, angel, music, battle } = game;
    for (const [n, [x, y, z, yaw]] of Object.entries(places)) {
      const one = arena.find(Number(n), -1);
      one.setPosition([x, y, z]);
      one.setTurn(turnOfYaw(yaw));
    }
    Object.assign(angel, { shown: 0.49, points: 0.9 });
    for (const [one, id] of [[own, 4], [rei, 104], [angel, 106]]) {
      one.setMind(makeMind(id, one));
      one.mindOff = false;
      one.forceIdle();
    }
    arena.dice.seed(5);
    const found = { rei: [], angel: [], states: [] };
    const note = (list, t, ...values) => {
      if (values.join() !== list.at(-1)?.slice(1).join()) list.push([t, ...values]);
    };
    for (let t = 1; t <= steps; t += 1) {
      arena.pad.set({ rx: leanFor(music) });
      arena.draw = rowFrom(5 + t * 7919);
      step(game);
      note(found.rei, t, rei.hp);
      note(found.angel, t, angel.hp);
      if (found.states.length < angelStates.length) note(found.states, t, angel.state, angel.slot);
      at[t]?.forEach((place, i) => place.forEach((part, axis) => near([rei, angel][i].position[2 * axis], part, 6, `step ${t}, ${'xz'[axis]}`)));
    }
    assert.deepEqual(found, { rei: reiPoints, angel: angelPoints, states: angelStates });
    playCello(game, step, () => battle.phase !== 'fight');
    assert.deepEqual([own.hp, battle.result], [3, 1]);
  });
}
