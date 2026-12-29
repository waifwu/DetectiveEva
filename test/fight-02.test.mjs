// Fight 2, from the story in chapter 1 and back into it: the tutorial, and an angel that can look like Eva 01 or like a
// house. The numbers of "as in the original" were measured by running the original's own code with the same places, dice
// and input. Run with: node --test test/
import assert from 'node:assert/strict';
import test from 'node:test';

import { Assets } from '../engine/assets.mjs';
import { SHAPE } from '../engine/battle/cast/striped-angel.mjs';
import { READY } from '../engine/battle/fight.mjs';
import { padAt, parseInput } from '../engine/battle/pad.mjs';
import { STATE } from '../engine/battle/states.mjs';
import { turnOfYaw } from '../engine/battle/turns.mjs';
import { FightHud } from '../web/windows/hud/fight-hud.mjs';
import { angelGloss, glossOf, hintOf, tutorialGloss } from '../web/windows/hud/glosses.mjs';
import { DEVICES } from '../web/windows/hud/names.mjs';
import { createAssets, readData } from './assets.mjs';
import { changesOf } from './begin-at.mjs';
import { begin, SECOND, skipping, step, tell, until } from './telling.mjs';
import { TutorialPlayer } from './tutorial-player.mjs';

const FIGHT = 2;
const [OWN, ANGEL] = [101, 201];
const [CLOUD, BLOW] = [442, 432]; // effects
const LAST_WORDS = 'sgr2000003';
const ONLY_FIGHTS = { 'btl/002/001': '' }; // no lessons, and nobody wins or loses

const near = (value, wanted, by, what) => assert.ok(Math.abs(value - wanted) <= by, `${what}: ${value} is not ${wanted}`);

const look = (game) => {
  const { arena } = game.story.battle;
  return { eva: arena.find(OWN, -1), angel: arena.find(ANGEL, -1) };
};

/** Lets a player who can read have the controller until the fight is decided. `see` is asked after every step. */
function play(game, options, see = () => {}) {
  const { battle } = game.story;
  const player = new TutorialPlayer(battle.arena, options);
  return until(game, () => {
    see();
    if (battle.phase === 'fight') battle.arena.pad.set(player.next());
    return battle.phase === 'end';
  }, 400 * SECOND);
}

/** What the big texts let her do, all at once. */
function learn({ battle }, lessons = 4) {
  for (let i = 0; i < lessons; i += 1) battle.tutorial.nextStep();
}

// The story

test('chapter 1 leads into the fight, and after the lessons a won one leads on', () => {
  const game = tell({ scripts: { 'adv/t': '<battle 108>' } });
  const { story, audio, troubles } = game;
  assert.ok(READY.has(FIGHT));
  story.start({ name: 't' });
  until(game, skipping(game, () => story.battle));
  assert.deepEqual([story.battle.id, story.variables.number(11), story.variables.number(10)], [FIGHT, FIGHT, 0]);
  until(game, () => story.battle.phase === 'fight');
  const { battle } = story;
  const { eva, angel } = look(game);
  assert.deepEqual([eva.hp, angel.hp, battle.arena.player === eva], [100, 60, true]);

  const texts = [];
  const lessons = [];
  const rates = [];
  let wokeUp = null; // the lesson
  audio.heard = [];
  play(game, {}, () => {
    const { centre } = battle.talk ?? {};
    if (battle.frozen && centre.text !== texts.at(-1)) texts.push(centre.text);
    if (battle.tutorial.lesson !== lessons.at(-1)) lessons.push(battle.tutorial.lesson);
    if (battle.tutorial.lesson < 3) rates.push(eva.sync);
    if (angel.mind.state !== 'wait') wokeUp ??= battle.tutorial.lesson;
  });
  assert.deepEqual(texts.map((text) => text.trim().slice(0, 6)), ['左スティック', '△ボタンでジ', '□ボタンでパ', '死徒を倒せ！']);
  assert.deepEqual(lessons, [-1, 0, 1, 2, 3]);
  assert.equal(wokeUp, 3, 'the angel waits for the last text');
  near(Math.min(...rates), Math.max(...rates), 0.02, 'the sync rate stands still until then');
  assert.deepEqual([battle.result, battle.givenUp, story.variables.number(10)], [1, false, 1]);
  assert.deepEqual([angel.hp, eva.hp > 0, audio.heard.at(-1)], [0, true, LAST_WORDS]);
  until(game, () => !story.battle, 3 * SECOND);
  assert.equal(story.script.name, 'adv/01/10');
  until(game, () => story.inCutscene, 3 * SECOND);
  assert.deepEqual([story.variables.number(13), troubles()], [1, []]);
});

test('who runs after the angel and doesn\'t strike falls, and the story knows it', () => {
  const game = begin(FIGHT);
  const { story, battle } = game;
  const { eva, angel } = look(game);
  let begins = 0;
  const steps = play(game, { strikes: false }, () => { begins += battle.tutorial.allows(3) ? 0 : 1; });
  assert.ok(steps - begins > 30 * SECOND, `after ${steps - begins} steps`);
  assert.deepEqual([battle.result, story.variables.number(10), eva.hp, angel.hp], [2, 2, 0, 60]);
  until(game, () => !story.battle, 3 * SECOND);
  assert.equal(story.script.name, 'adv/01/10', 'nobody is asked whether to try again');
  until(game, () => story.inCutscene, 3 * SECOND);
  assert.equal(story.variables.number(13), 2);
});

test('a player who has had enough gives up, and the story goes on as if it was won', () => {
  const game = begin(FIGHT);
  const { story, battle } = game;
  story.skipFight();
  assert.deepEqual([battle.givenUp, battle.result], [true, 1]);
  until(game, () => !story.battle, 3 * SECOND);
  assert.deepEqual([story.script.name, story.variables.number(10)], ['adv/01/10', 1]);
});

test('files that come late, as in the page, hold up the start and nothing else', async () => {
  const asked = new Set();
  const game = tell({
    scripts: { 'adv/t': `<battle ${FIGHT}>`, ...ONLY_FIGHTS },
    assets: new Assets((path) => new Promise((resolve) => {
      asked.add(path);
      setImmediate(() => resolve(readData(path)));
    })),
  });
  const { story } = game;
  story.start({ name: 't' });
  let steps = 0;
  for (; story.battle?.phase !== 'fight'; steps += 1) {
    assert.ok(steps < 20 * SECOND, `waits in vain at ${story.location}`);
    step(game);
    await new Promise(setImmediate);
  }
  assert.ok(steps < 4 * SECOND, `${steps} steps`);
  for (const n of [216, CLOUD]) assert.ok([...asked].some((path) => path.includes(`/${n}/`)), `${n} is here before it is needed`);
  const { angel } = look(game);
  for (const shape of [SHAPE.house, SHAPE.eva, SHAPE.own]) {
    angel.changeShape(shape);
    for (let i = 0; i < 10; i += 1) step(game);
    assert.deepEqual([angel.shape, angel.model?.ready ?? true, Boolean(angel.player.current)], [shape, true, true]);
  }
});

// The lessons

test('before a text has been read she can\'t do what it is about', () => {
  const game = begin(FIGHT, { scripts: ONLY_FIGHTS });
  const { arena } = game;
  const { eva } = look(game);
  const tries = [{ ly: -1 }, { triangle: 1 }, { l2: 1 }, { square: 1 }, { cross: 1 }, { circle: 1 }, { circle: 1, lx: 1 }];
  const does = () => tries.map((pad) => {
    const states = new Set();
    for (let i = 0; i < 160; i += 1) {
      arena.pad.set(i < 10 ? pad : {});
      step(game);
      states.add(eva.state);
    }
    return [...states].filter((state) => state !== STATE.idle)[0] ?? null;
  });
  const { walk, jump, grab, attack, guard, step: dodge } = STATE;
  const seen = [does()];
  for (let i = 0; i < 3; i += 1) {
    learn(game, 1);
    seen.push(does());
  }
  assert.deepEqual(seen, [
    Array(7).fill(null),
    [walk, null, null, null, null, null, walk],
    [walk, jump, grab, null, null, null, walk],
    [walk, jump, grab, attack, attack, guard, dodge],
  ]);
});

test('the help says what is still missing, for every device', () => {
  const game = begin(FIGHT);
  const { battle } = game;
  const said = [];
  play(game, {}, () => {
    const line = tutorialGloss(battle.tutorial);
    if (line !== said.at(-1)) said.push(line);
  });
  assert.deepEqual(said.slice(1).filter((line) => !/^(Misato|Not that way)/.test(line)), [
    'Your turn: hold W, A, S or D and run for a moment.',
    'Your turn, once each: jump with I, grab with Space, even if nothing is there.',
    'Your turn: grab with Space, even if nothing is there.',
    'Your turn, once each: punch with J, kick with K, hold L and press W, A, S or D to dodge.',
    'Your turn, once each: kick with K, hold L and press W, A, S or D to dodge.',
    'Your turn: hold L and press W, A, S or D to dodge.',
    null,
  ]);
  const tasks = ['move', 'jump', 'grab', 'punch', 'kick', 'dodge'];
  for (const device of DEVICES) {
    const texts = [
      ...tasks.map((task) => tutorialGloss({ allows: () => false, tasks: [task] }, device)),
      ...['左スティックで', '△ボタンでジャンプ', '□ボタンでパンチ', '死徒を倒せ！'].map((line) => glossOf([line], FIGHT, device)),
      hintOf('ロックすることができるから試してみて', device),
    ];
    for (const text of texts) assert.doesNotMatch(text, /[{}]|undefined|null|Read this/, `${device}: ${text}`);
    if (device !== 'keys') assert.doesNotMatch(texts.join(), /Space|WASD|W, A/);
  }
});

test('the help says that she turns back by herself, where the angel is and what it looks like', () => {
  const game = begin(FIGHT, { scripts: ONLY_FIGHTS });
  const { battle } = game;
  const { eva, angel } = look(game);
  const hud = new FightHud({ fight: battle });
  hud.desk = { active: null };
  learn(game, 1);
  eva.setPosition([800, 2, 292]);
  step(game);
  assert.match(hud.hint, /^Not that way yet/);
  learn(game, 3);
  step(game);
  for (const one of [eva, angel]) one.mindOff = true;
  const { eye, target } = battle.arena.camera.view;
  const ahead = [target[0] - eye[0], target[2] - eye[2]].map((part, _, [x, z]) => part / Math.hypot(x, z));
  const says = (distance, turn) => { // clockwise, in quarters, seen from above
    const [x, z] = [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([a, b]) => [a * ahead[0] - b * ahead[1], a * ahead[1] + b * ahead[0]])[turn];
    angel.setPosition([eva.position[0] + x * distance, 2, eva.position[2] + z * distance]);
    return hud.hint;
  };
  assert.deepEqual([0, 1, 2, 3].map((turn) => /far away, ([a-z ]+)\. WASD/.exec(says(700, turn))?.[1]), ['ahead', 'to the right', 'behind you', 'to the left']);
  assert.match(says(500, 0), /^WASD run, J punch/);
  angel.changeShape(SHAPE.house);
  assert.match(says(700, 0), /far away, ahead, and looks like a building now\./);
  assert.match(says(500, 0), /^The Angel looks like a building now\. Strike it, and it turns back\. J punch/);
  angel.changeShape(SHAPE.eva);
  assert.match(says(500, 0), /^The Angel looks like Unit 01 now/);
  for (const device of DEVICES) for (const shape of Object.values(SHAPE)) for (const way of [null, 'ahead']) {
    const text = angelGloss({ shape, way }, device);
    if (text) assert.doesNotMatch(text, /[{}]|undefined|null/, `${device}: ${text}`);
  }
});

// The angel

test('nobody can hold the false Eva, and no blow costs it any points', () => {
  const game = begin(FIGHT, { scripts: ONLY_FIGHTS });
  const { eva, angel } = look(game);
  for (const one of [eva, angel]) one.mindOff = true;
  eva.setPosition([1700, 2, 900]);
  angel.setPosition([1700, 2, 780]);
  angel.setTurn(turnOfYaw(Math.PI));
  angel.changeShape(SHAPE.eva);
  step(game);
  assert.deepEqual([angel.n, angel.hpMax], [OWN, 60]);
  assert.ok(angel.getGrabbed(eva), 'from the front she gets hold of it');
  for (let i = 0; i < 3; i += 1) step(game);
  assert.deepEqual([eva.held ?? null, angel.holder ?? null], [null, null]);
  eva.forceIdle();
  eva.attack(0);
  eva.commit();
  angel.hitMemory = [];
  angel.takeHit(eva, 1);
  assert.equal(angel.hp, 60);
  angel.changeShape(SHAPE.own);
  assert.deepEqual([angel.n, angel.hpMax], [ANGEL, 60]);
  angel.hitMemory = [];
  angel.takeHit(eva, 1);
  assert.equal(angel.hp, 58);
});

test('she can act again when it runs away while it sucks at her', () => {
  const game = begin(FIGHT, { scripts: ONLY_FIGHTS });
  const { battle } = game;
  const { eva, angel } = look(game);
  learn(game, 4);
  eva.setPosition([-735, 2, -210]);
  angel.setPosition([-735, 2, -395]);
  angel.setTurn(turnOfYaw(Math.PI));
  angel.mind.target = eva;
  angel.mind.setState('decide');
  until(game, () => angel.mind.state === 'suck', 2 * SECOND);
  assert.deepEqual([angel.hasVictim, eva.mindOff], [true, true]);
  angel.hp = 40; // a car that she threw before
  until(game, () => angel.mind.state === 'flee', 5);
  assert.deepEqual([angel.hasVictim, eva.mindOff, battle.canPause], [false, false, true]);
});

// As in the original

/** Both at their places after all lessons but `missing`, the dice at their beginning. `moves`: where she is put later, by step. */
function measure({ places, seed = 5, lessons = 4, input, steps, moves = {} }) {
  const game = begin(FIGHT, { scripts: ONLY_FIGHTS });
  const { arena } = game;
  const { eva, angel } = look(game);
  const put = (one, [x, y, z, yaw]) => {
    one.setPosition([x, y, z]);
    one.setTurn(turnOfYaw(yaw));
  };
  put(eva, places[OWN]);
  if (places[ANGEL]) put(angel, places[ANGEL]);
  learn(game, lessons);
  arena.dice.seed(seed);
  const rules = parseInput(input);
  const hers = changesOf(() => [eva.state, eva.slot]);
  const its = changesOf(() => [angel.shape, angel.state, angel.slot]);
  const points = changesOf(() => [eva.hp, angel.hp]);
  const at = {};
  for (let t = 1; t <= steps; t += 1) {
    if (moves[t]) put(eva, moves[t]);
    arena.pad.set(padAt(rules, t));
    step(game);
    for (const list of [hers, its, points]) list.note(t);
    at[t] = [eva, angel].map(({ position: [x, , z] }) => [x, z]);
  }
  return { eva: hers.found, angel: its.found, points: points.found, at };
}
/** Places as `[[x, z] of her, [x, z] of it]` by step. */
function compare(at, wanted) {
  for (const [t, places] of Object.entries(wanted)) {
    places.forEach((place, i) => place.forEach((x, axis) => near(at[t][i][axis], x, 3, `step ${t}, ${['she', 'it'][i]}`)));
  }
}

const HOUSE = [-735, 2, -395, 0]; // where it finds the first house

test('it becomes a house, is itself again after a blow, and then sucks at her until it looks like her, as in the original', () => {
  const { eva, angel, points, at } = measure({
    places: { [OWN]: [3500, 2, 900, 0], [ANGEL]: HOUSE }, moves: { 520: [-735, 2, -280, 0] }, steps: 1700,
    input: '560-562 square\n600-602 cross\n900-902 cross\n1000-1002 square',
  });
  assert.deepEqual(eva, [
    [1, 1, 1], [560, 13, 60], [608, 1, 1], [756, 16, 40], [827, 1, 1], [893, 16, 40], [964, 1, 1], [1000, 13, 60], [1031, 16, 40],
    [1033, 16, 41], [1107, 1, 1], [1108, 16, 42], [1178, 14, 43], [1590, 16, 40], [1661, 1, 1],
  ]);
  assert.deepEqual(angel, [
    [1, 0, 1, 1], [6, 0, 13, 60], [129, 0, 1, 1], [130, 0, 13, 61], [213, 0, 1, 1], [214, 0, 13, 62], [352, 0, 1, 1], [354, 2, 1, 1],
    [594, 0, 16, 41], [667, 0, 1, 1], [680, 0, 3, 10], [688, 0, 1, 1], [697, 0, 13, 63], [829, 0, 1, 1], [834, 0, 13, 63], [966, 0, 1, 1],
    [972, 0, 13, 60], [1095, 0, 1, 1], [1096, 0, 13, 62], [1234, 0, 1, 1], [1236, 1, 1, 1], [1322, 1, 3, 10], [1372, 1, 1, 1],
    [1553, 1, 13, 61], [1607, 1, 1, 1],
  ]);
  assert.deepEqual(points, [[1, 100, 60], [755, 98, 60], [892, 96, 60], [1589, 95, 60]]);
  compare(at, {
    600: [[-711.7, -301], [-743.2, -437]], 900: [[-710.4, -299.3], [-739.5, -436.5]], 1200: [[-547.3, -229.5], [-739.5, -436.5]],
    1500: [[-547.3, -229.5], [-636.9, -326]], 1700: [[-545.1, -228.5], [-627.8, -315.5]],
  });
});

test('she is sent back from where she has no business yet, as in the original', () => {
  const { eva, at } = measure({ places: { [OWN]: [600, 2, 100, 0] }, lessons: 3, steps: 700, input: '1-500 ly=1\n520-522 square' });
  const turns = [40, 138, 236, 334, 432]; // the stick leads her there again and again
  assert.deepEqual(eva, [[1, 3, 15], ...turns.flatMap((t) => [[t - 1, 1, 1], [t, 3, 15]]), [501, 1, 1], [520, 13, 60], [568, 1, 1]]);
  const she = { 30: [655.7, 206.9], 60: [679.6, 193.8], 120: [585.9, 184.1], 200: [443.4, 104.5], 400: [467.9, 132.3], 700: [525.4, 158.3] };
  compare(at, Object.fromEntries(Object.entries(she).map(([t, place]) => [t, [place]])));
});
