// Fight 13, from the story in chapter 4 and back into it: the ball has to be trampled on, and shaken off when it sits on
// Eva 01. The numbers of "as in the original" were measured by running the original's own code with the same places,
// dice and input.
// Run with: node --test test/
import assert from 'node:assert/strict';
import test from 'node:test';

import { Assets } from '../engine/assets.mjs';
import { AIR_STATE } from '../engine/battle/body.mjs';
import { READY } from '../engine/battle/fight.mjs';
import { STATE } from '../engine/battle/states.mjs';
import { Solids } from '../formats/hits.mjs';
import { modeOf } from '../web/pad-keys.mjs';
import { aimOf, pressGloss, smallGloss } from '../web/windows/hud/glosses.mjs';
import { buttonName } from '../web/windows/hud/names.mjs';
import { readData } from './assets.mjs';
import { BacillusPlayer } from './bacillus-player.mjs';
import { beginAt, changesOf } from './begin-at.mjs';
import { SECOND, begin, skipping, step, tell, until } from './telling.mjs';

const STAMP = 4; // points
const FAR = 90000; // cm: where 102 and 104 are in the meantime
const ITS_LAST_WORDS = 'snj02001066';
const JINGLE_LOST = 26;
const BUTTONS = ['l1', 'l2', 'square', 'triangle', 'circle', 'cross', 'r1', 'r2'];

const near = (value, wanted, by, what) => assert.ok(Math.abs(value - wanted) <= by, `${what}: ${value} is not ${wanted}`);

/** What the tests want to know of a fight that runs. */
function look(game) {
  const { battle } = game.story;
  const { arena } = battle;
  const [own, ball, asuka, rei] = [101, 217, 102, 104].map((n) => arena.find(n, -1));
  const [right, left, asks] = ['AnalogStick', 'AnalogStick2', 'Continuation'].map((name) => battle.hud.find(({ kind }) => kind === name));
  return { ...game, battle, arena, own, ball, asuka, rei, right, left, asks };
}

const beginIt = (options) => look(begin(13, options));

/** Lets a player who knows how it is done have the controller, until something happens. */
function play(game, options, happens = () => game.battle.phase === 'end') {
  const player = new BacillusPlayer(game.arena, options);
  return until(game, () => {
    if (game.battle.phase === 'fight') game.arena.pad.set(player.next());
    return happens();
  });
}

/** The ball has just struck her. */
function struck(options) {
  const game = beginIt(options);
  const { own, ball, arena } = game;
  for (const one of [game.asuka, game.rei]) one.mindOff = true;
  ball.hasHit = true;
  own.takeHit(ball, 0x100);
  arena.pad.set({});
  return game;
}

// The story

test('chapter 4 leads into the fight, and a won one leads on', () => {
  const game = tell({ scripts: { 'adv/t': '<battle 413>' } });
  const { story, troubles } = game;
  assert.ok(READY.has(13));
  story.start({ name: 't' });
  until(game, skipping(game, () => story.battle));
  assert.deepEqual([story.battle.id, story.variables.number(10)], [13, 0]);
  until(game, () => story.battle.phase === 'fight');
  const fight = look(game);
  const { battle, own, ball } = fight;
  const steps = play(fight);
  assert.ok(steps < 100 * SECOND, `${steps} steps`);
  assert.deepEqual([battle.result, battle.givenUp, story.variables.number(10), ball.hp], [1, false, 1, 0]);
  assert.ok(own.hp > 0);
  until(game, () => !story.battle, 2 * SECOND);
  assert.match(story.location, /^adv\/07\/09/);
  assert.deepEqual([story.over, troubles()], [null, []]);
});

test('who never shakes it off has no points left after 39 seconds, and is asked whether to try again', () => {
  const game = struck();
  const { story, audio, battle, own, ball, troubles } = game;
  until(game, () => own.isSatOn, 6 * SECOND);
  const steps = until(game, () => own.hp < 1);
  near(steps, 13 * 180, 200, 'steps of thirteen times eight points');
  assert.deepEqual([own.hp, ball.hp], [0, 20]);
  until(game, () => battle.phase === 'end', 11 * SECOND);
  assert.deepEqual([battle.result, story.variables.number(10)], [2, 2]);
  audio.heard = [];
  const wait = until(game, () => story.request, 10 * SECOND);
  near(wait, 300, 5, 'steps of the end');
  assert.deepEqual(audio.heard, [ITS_LAST_WORDS, JINGLE_LOST]);
  assert.deepEqual([story.request.type, story.request.id], ['continue', 13]);

  story.answer(true);
  assert.notEqual(story.battle, battle);
  until(game, () => story.battle.phase === 'fight');
  const again = look(game);
  assert.deepEqual([again.own.hp, again.ball.hp, again.own.isSatOn, Boolean(again.left.isShown), story.variables.number(10)], [100, 20, false, false, 0]);
  assert.deepEqual(troubles(), []);
});

test('a player who does nothing is found by the ball', () => {
  const game = beginIt();
  play(game, { goes: false, shakes: 0 });
  assert.deepEqual([game.battle.result, game.own.hp], [2, 0]);
});

test('a player who has had enough gives up, and the story goes on as if it was won', () => {
  const game = beginIt();
  const { story, battle } = game;
  story.skipFight();
  assert.deepEqual([battle.givenUp, battle.result, story.variables.number(10)], [true, 1, 1]);
  until(game, () => !story.battle, 2 * SECOND);
  assert.match(story.location, /^adv\/07\/09/);
});

test('files that come late, as in the page, hold up the start and nothing else', async () => {
  const game = tell({
    scripts: { 'adv/t': '<battle 13>' },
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
  assert.ok(steps < 3 * SECOND, `all files of somebody are asked for at once: ${steps} steps`);
  const fight = look(game);
  assert.deepEqual([fight.own.hp, fight.ball.hp, fight.arena.fighters.length], [100, 20, 5]);
  play(fight);
  assert.equal(fight.battle.result, 1);
});

// Under her foot

test('near the ball the scene begins: the two alone, a button, and the stamp costs it four points', () => {
  const game = beginIt();
  const { own, ball, asuka, rei, asks, arena, battle } = game;
  play(game, {}, () => ball.mind.isUnderFoot);
  step(game);
  assert.equal(modeOf(battle), 'stamp', 'the eight are there before one of them is shown');
  const others = [...arena.fighters, ...arena.objects].filter((one) => one !== own && one !== ball && one.type >= 3);
  assert.ok(others.length > 8 && others.every(({ vanished, collides }) => vanished && !collides.move));
  assert.ok(asuka.position[0] < -FAR && rei.position[0] < -FAR);
  assert.deepEqual([own.position, ball.position].map((place) => place.map(Math.round)), [[198, 2, -716], [134, 2, -730]]);
  assert.deepEqual([own.vanished, ball.vanished, ball.isLoose, ball.trails.length], [true, false, false, 0]);

  near(until(game, () => asks.button), 152, 2, 'steps until a button is shown');
  assert.ok(BUTTONS.includes(asks.button));
  assert.deepEqual([modeOf(battle), own.vanished, own.nextSlot || own.slot], ['stamp', false, 102]);
  arena.pad.set({ [asks.button]: 1 });
  step(game);
  assert.deepEqual([asks.button, own.answer, modeOf(battle)], [null, 2, 'fight']);
  near(until(game, () => ball.hp < 20), 98, 2, 'steps from the button to the blow');
  assert.deepEqual([ball.hp, ball.mind.isUnderFoot, ball.isLoose, ball.trails.length], [20 - STAMP, false, true, 1]);
  assert.equal(ball.air, AIR_STATE.falling);
  assert.ok(others.every(({ vanished }) => !vanished));
  assert.deepEqual(others.filter(({ collides }) => !collides.move).map(({ n }) => n).sort(), [103, 336]);
  step(game);
  assert.ok(asuka.position[0] > -FAR && rei.position[0] > -FAR);
});

test('with next to no sync rate her foot goes up slowly, and she still stamps on it', () => {
  const game = beginIt();
  const { own, ball, asks } = game;
  play(game, {}, () => ball.mind.isUnderFoot);
  own.setSync(0.05, true);
  play(game, { delay: 1 }, () => asks.button);
  play(game, { delay: 1 }, () => ball.mind.isAimedAt);
  step(game);
  assert.equal(own.slot, 102, 'the ball is ready before her foot is');
  until(game, () => ball.hp < 20, 5 * SECOND);
  assert.deepEqual([ball.hp, ball.mind.isUnderFoot], [20 - STAMP, false]);
});

test('a blow in the step in which it could be caught as well counts first', () => {
  const game = beginIt();
  const { own, ball, asuka, rei } = game;
  for (const one of [asuka, rei]) one.mindOff = true;
  for (let i = 0; i < 5; i += 1) step(game);
  const [x, y, z] = own.position;
  ball.setPosition([x + 50, y, z]);
  ball.body.velocity = [0, 0, 0];
  ball.setAir(AIR_STATE.ground);
  ball.hasHit = true;
  assert.equal(own.state, STATE.idle);
  step(game);
  assert.deepEqual([ball.mind.state, ball.mind.isUnderFoot], ['struck', false]);
  until(game, () => ball.mind.state === 'hop', 10 * SECOND);
  assert.deepEqual([own.vanished, own.collides.move, ball.vanished, ball.collides.move], [false, true, false, true]);
  play(game);
  assert.equal(game.battle.result, 1, 'and the fight can be won');
});

test('another button, or none in a second, and it gets away', () => {
  for (const [options, steps] of [[{ answers: false, delay: 5 }, 180], [{ delay: 1000 }, 200]]) {
    const game = beginIt();
    const { own, ball, asks } = game;
    play(game, options, () => asks.button);
    const asked = play(game, options, () => !asks.button);
    near(asked, options.answers === false ? 5 : 60, 1, 'steps it was shown');
    assert.equal(own.answer, 3);
    near(play(game, options, () => own.nextSlot === 104 || own.slot === 104), steps, 2, 'steps until her foot comes down');
    play(game, options, () => !ball.mind.isUnderFoot);
    assert.deepEqual([ball.hp, own.hp], [20, 100]);
  }
});

test('the button is any of the eight, by the dice', () => {
  const seen = new Set();
  const { arena, own, ball, asks } = beginIt();
  for (let i = 0; i < 8; i += 1) {
    const { mind } = own;
    arena.dice.below = (n) => { assert.equal(n, 8); return i; };
    ball.mind.isUnderFoot = true;
    ball.mind.asks = true;
    own.setMind(new mind.constructor(own));
    own.mind.think(1);
    own.mind.think(1);
    seen.add(asks.button);
  }
  assert.deepEqual([...seen], BUTTONS);
});

test('nothing but her stamp hurts it', () => {
  const { own, ball, asuka } = beginIt();
  for (const one of [own, asuka]) {
    one.attack(0);
    one.commit();
    ball.takeHit(one, 1);
    ball.hitMemory = [];
  }
  assert.equal(ball.hp, 20);
  Object.assign(own, { nextState: STATE.attack, nextSlot: 104, thenState: 0, thenSlot: 0 });
  own.commit();
  ball.takeHit(own, 1);
  assert.equal(ball.hp, 20 - STAMP);
});

// Its body

test('in a corner the wall counts that the original finds first, and off that one it bounces', () => {
  const { ball, arena } = beginIt();
  ball.setAir(AIR_STATE.falling);
  ball.setPosition([585.0756, 70.3908, 191.6897]); // as in the original in a step of its own, with that speed
  ball.body.velocity = [4.8873, -11.6505, 16.1711];
  ball.shapes.place(ball.frames);
  const touch = ball.solids.touch(arena.place.walls);
  assert.deepEqual(touch[1].at.map(Math.round), [1015, 238, -1716], 'and not the one behind it');
  assert.equal(ball.touchesWall(touch), true);
  [-1.7106, -4.0777, 5.6599].forEach((wanted, i) => near(ball.velocity[i], wanted, 0.001, `speed ${'xyz'[i]}`));
});

test('things around it count within 250 cm, up and down too', () => {
  const { ball, own, arena } = beginIt();
  const place = [0, 2, 0];
  ball.setPosition(place);
  own.setPosition([0, 2, 3000]);
  ball.mind.setState('hop');
  const drawsWith = (height) => {
    let count = 0;
    const thing = { n: 336, away: false, files: {}, position: [249, 2 + height, 0] };
    Object.defineProperty(arena, 'objects', { configurable: true, get: () => [thing] });
    arena.draw = () => {
      count += 1;
      return 2; // no leap
    };
    ball.setAir(AIR_STATE.ground);
    ball.sticks = false;
    ball.mind.think(1);
    assert.equal(ball.air, AIR_STATE.falling, 'it has hopped');
    return count;
  };
  const [near249, far251] = [0, 30].map(drawsWith);
  assert.equal(near249 - far251, 2, 'a way is drawn for the one thing that is near enough');
});

test('of two shapes that touch two others, the first of the others counts', () => {
  const balls = (...places) => new Solids({
    nodes: places.map((x) => ({ bone: -1, mask: 1, shapes: [{ box: false, center: [x, 0, 0], half: [0, 0, 0], radius: 10 }] })),
  }, 1);
  const [mine, theirs] = balls(100, 0).touch(balls(5, 105)); // each of them touches another one (0x295d38)
  assert.deepEqual([mine.at[0], theirs.at[0]], [0, 5]);
});

test('its red ribbon is four centimetres wide', () => {
  const game = beginIt();
  for (let i = 0; i < 40; i += 1) step(game);
  const [{ points, color, count }] = game.ball.trails;
  assert.deepEqual([count, color], [33, [1, 0, 0, 1]]);
  for (let i = 0; i < points.length; i += 6) near(Math.hypot(points[i] - points[i + 3], points[i + 1] - points[i + 4], points[i + 2] - points[i + 5]), 4, 0.01, 'its width');
});

// On her

test('it sits down on her, and 81 changes of direction shake it off', () => {
  const game = struck();
  const { own, ball, left, right, battle, arena } = game;
  assert.equal(own.answer, 1);
  until(game, () => own.isSatOn, 6 * SECOND);
  assert.ok(ball.vanished);
  until(game, () => left.isShown, 6 * SECOND);
  assert.deepEqual([right.isShown, modeOf(battle), own.slot], [true, 'shake', 90]);
  assert.equal(right.time - left.time, 24, 'the two pictures lean to opposite sides');
  let presses = 0;
  until(game, () => { // one key of the eight again and again, as anybody would
    if (!own.isSatOn || own.answer === 0) return true;
    presses += 1;
    arena.pad.set({ lx: 1 });
    step(game);
    arena.pad.set({});
    return false;
  });
  near(presses, 81, 1, 'presses');
  assert.deepEqual([own.answer, left.isShown, right.isShown, modeOf(battle)], [0, false, false, 'fight']);
  until(game, () => !ball.vanished, 3);
  assert.ok(!own.isSatOn && ball.air === AIR_STATE.falling);
  ball.mindOff = true; // it may begin the scene at once
  const rests = until(game, () => {
    arena.pad.set({ lx: 1 });
    return own.state !== STATE.idle;
  }, 2 * SECOND);
  near(rests, 60, 4, 'steps until she can walk');
});

test('every three seconds it costs her eight points, and at rest she stands still', () => {
  const game = struck();
  const { own, left } = game;
  until(game, () => left.isShown, 11 * SECOND);
  const before = own.hp;
  near(until(game, () => own.hp < before, 4 * SECOND), 180, 2, 'steps');
  assert.deepEqual([before - own.hp, own.slot], [8, 90]);
});

// The words on the page

test('the page says what to do, with the names of the keys, the buttons of the gamepad, and those for fingers', () => {
  assert.match(aimOf(13), /the little Angel.*press the key that is shown.*WASD and IJKL/);
  assert.match(aimOf(13, 'gamepad'), /both sticks/);
  assert.match(aimOf(13, 'touch'), /press the button that is shown/);
  assert.match(smallGloss('shake', 'touch'), /stick.*buttons/);
  assert.match(smallGloss('shake'), /WASD and IJKL/);
  assert.deepEqual(BUTTONS.map((button) => buttonName(button)), ['Q', 'E', 'J', 'I', 'L', 'K', 'O', 'U']);
  assert.match(pressGloss('r2'), /press U/);
  const names = ['touch', 'gamepad', 'xbox'].map((device) => pressGloss('triangle', device));
  assert.deepEqual(names, ['Jump', '△', 'Y'].map((name) => `Stamp on it: press ${name} now`));
});

// As in the original

/** With the ball at rest, and nothing left of what it did before. */
function arrange(options) {
  const game = beginAt(13, { anew: [101, 217], idle: [102, 104], ...options });
  const [own, ball] = [101, 217].map((n) => game.arena.find(n, -1));
  for (const one of [own, ball]) {
    one.setAir(AIR_STATE.ground);
    one.body.velocity.fill(0);
  }
  Object.assign(ball, { leaps: false, willStick: false, sticks: false, hasHit: false });
  return { ...game, own, ball };
}

const OTHERS = { 102: [900, 2, -900, 0], 104: [900, 2, -1100, 0] };
/** Both sticks to and fro, eight steps each time. */
const shaking = (from, times) => Array.from({ length: times }, (_, i) => {
  const side = i % 2 ? -1 : 1;
  return `${from + i * 4}-${from + i * 4 + 3} lx=${side} ry=${side}`;
}).join('\n');

const RUNS = {
  stamp: {
    places: { 101: [0, 2, -600, 0], 217: [0, 2, -540, 0], ...OTHERS },
    minds: { 217: 'circle' },
    input: '160-163 l2',
    steps: 400,
    button: [152, 'l2'],
    own: [[1, 1, 1, 0], [151, 13, 102, 0], [160, 13, 102, 2], [191, 1, 103, 2], [239, 13, 104, 0], [259, 1, 1, 0]],
    ball: [[1, 'underFoot', 18, 0, 20], [258, 'underFoot', 14, 0, 16], [259, 'hop', 1, 1, 16], [260, 'circle', 1, 1, 16], [332, 'circle', 3, 10, 16]],
    at: { 200: [[198, 2, -716], [213.6, 2, -790]], 300: [[198, 2, -716], [213.6, 174.7, -929.4]] },
  },
  late: {
    places: { 101: [0, 2, -600, 0], 217: [0, 2, -540, 0], ...OTHERS },
    minds: { 217: 'circle' },
    input: '',
    steps: 600,
    button: [152, 'l2'],
    own: [[1, 1, 1, 0], [151, 13, 102, 0], [191, 1, 103, 0], [212, 1, 103, 3], [413, 13, 104, 0], [549, 1, 1, 0]],
    ball: [[1, 'underFoot', 18, 0, 20], [336, 'underFoot', 1, 1, 20], [492, 'hop', 1, 1, 20], [575, 'circle', 1, 1, 20], [592, 'circle', 3, 10, 20]],
    at: { 300: [[198, 2, -716], [279.1, 2, -839.1]], 400: [[198, 2, -716], [559.1, 2, -1049.1]], 500: [[198, 2, -716], [577.3, 20.9, -1061.4]], 600: [[198, 2, -716], [325.5, 2, -806.6]] },
  },
  leap: {
    places: { 101: [0, 2, -900, 0], 217: [0, 2, -500, 0], ...OTHERS },
    minds: { 217: 'leap' },
    input: shaking(620, 60),
    steps: 1000,
    own: [
      [1, 1, 1, 0], [105, 1, 1, 1], [106, 14, 43, 1], [241, 14, 47, 1], [294, 15, 48, 1], [413, 1, 91, 1], [414, 1, 90, 1], [620, 1, 91, 1],
      [780, 1, 1, 0], [840, 3, 15, 0], [860, 1, 1, 0],
    ],
    hp: [[1, 100], [593, 92], [773, 84]],
    ball: [
      [1, 'leap', 1, 1, 20], [102, 'hop', 1, 1, 20], [103, 'circle', 1, 1, 20], [106, 'struck', 1, 1, 20], [226, 'jumpOn', 1, 1, 20],
      [272, 'sit', 1, 1, 20], [781, 'hop', 1, 1, 20], [782, 'circle', 1, 1, 20], [813, 'circle', 3, 10, 20], [887, 'circle', 1, 1, 20],
      [888, 'hop', 1, 1, 20], [978, 'leap', 1, 1, 20],
    ],
    at: {
      100: [[0, 2, -900], [159.5, 6.3, -1048.7]], 200: [[0, 2, -900], [31, 2, -1401.4]], 300: [[0, 2, -900], [-4.8, 15.1, -835.3]],
      600: [[17.3, 2, -1003.4], [23.9, 148.1, -1021.6]], 800: [[17.3, 2, -1003.4], [63.5, 78.4, -1115]],
      900: [[58.5, 2, -1074.3], [62.6, 110.5, -1862.8]], 1000: [[58.5, 2, -1074.3], [97.4, 16, -2154.2]],
    },
  },
};

/** The clips of Eva 01 are as fast as the sync rate says, which wavers: they may end a step apart. */
function compareRows(found, wanted, what) {
  assert.deepEqual(found.map(([, ...rest]) => rest), wanted.map(([, ...rest]) => rest), what);
  found.forEach(([t], i) => near(t, wanted[i][0], 1, `${what}, step of ${wanted[i].slice(1)}`));
}

for (const [name, run] of Object.entries(RUNS)) {
  test(`step for step as in the original: ${name}`, () => {
    const game = arrange(run);
    const { own, ball, arena } = game;
    const asks = arena.fight.hud.find(({ kind }) => kind === 'Continuation');
    const [hers, points, its, asked] = [
      () => [own.state, own.slot, own.answer], () => [own.hp], () => [ball.mind.state, ball.state, ball.slot, ball.hp], () => [asks.button ?? null],
    ].map(changesOf);
    game.run(run.input, run.steps, (t) => {
      for (const row of [hers, points, its, asked]) row.note(t);
      run.at[t]?.forEach((wanted, i) => [own, ball][i].position.forEach((part, k) => near(part, wanted[k], 0.6, `step ${t}, ${i ? 'the ball' : 'Eva 01'}`)));
    });
    compareRows(hers.found, run.own, 'Eva 01');
    compareRows(points.found, run.hp ?? [[1, 100]], 'her points');
    compareRows(its.found, run.ball, 'the ball');
    if (run.button) assert.deepEqual(asked.found[0], run.button);
  });
}
