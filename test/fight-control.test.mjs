// The controller and the minds: from buttons, and from what the computer decides, to what the bodies are asked for.
// The timelines were measured in the original program with the same input, the same places and the same sync rate
// (specs/control.md, specs/minds.md).
import assert from 'node:assert/strict';
import test from 'node:test';

import { Arena } from '../engine/battle/arena.mjs';
import { RESULT } from '../engine/battle/combat.mjs';
import { ComputerMind } from '../engine/battle/minds/computer.mjs';
import { DuelMind } from '../engine/battle/minds/duel.mjs';
import { HelperMind } from '../engine/battle/minds/helper.mjs';
import { makeMind } from '../engine/battle/minds/index.mjs';
import { PlayerMind } from '../engine/battle/minds/player.mjs';
import { QueueMind } from '../engine/battle/minds/queue.mjs';
import { Pad, padAt, parseInput } from '../engine/battle/pad.mjs';
import { HOLD, STATE } from '../engine/battle/states.mjs';
import { turnOfYaw } from '../engine/battle/turns.mjs';
import { createAssets } from './assets.mjs';
import { startFight, step as stepStory } from './fight-trace.mjs';

const EVA01 = 101;
const [FRIEND, ENEMY] = [1, 2];
const PLAYER = 1;
const DEGREE = Math.PI / 180;
const SETTLE = 90; // steps
const assets = createAssets();

const near = (value, wanted, most, what) => assert.ok(Math.abs(value - wanted) <= most, `${what}: ${value} instead of ${wanted}`);

/** For characters: `assert.equal` would print all that hangs on them. */
const same = (one, other, what = 'who it is') => assert.ok(one === other, `${what}: ${one?.n} instead of ${other?.n}`);

/** An arena without a place. The sync rates don't waver, and nobody has another mind than what a test gives him. */
function arenaWith(...cast) {
  const arena = new Arena({ assets, random: () => 0.5, seed: 5 });
  arena.dice.below = () => 1;
  const members = cast.map(({ x = 0, y = 0, z = 0, ...options }) => {
    arena.make({ set: 1, side: FRIEND, ...options });
    arena.current.move({ x, y, z });
    return arena.current;
  });
  play(arena, 60);
  return { arena, members };
}

/** Steps with these controls held. `look(step)` comes after each. */
function play(arena, steps, controls = {}, look = () => {}) {
  for (let step = 0; step < steps; step += 1) {
    arena.pad.set(controls);
    arena.pad.step();
    arena.update();
    look(step);
  }
}

/** Stands still and looks along -z. */
const fixedCamera = () => {
  const [eye, target] = [[0, 200, 600], [0, 100, 0]];
  return { eye, target, view: { eye, target }, yaw: Math.PI, lockTarget: null, followLink() {}, update() {} };
};

/** Eva 01 with the common controls, and whoever else there is. */
function playing(sync, ...others) {
  const { arena, members: [eva, ...rest] } = arenaWith({ n: EVA01 }, ...others);
  arena.camera = fixedCamera();
  eva.setSync(sync, true);
  eva.setMind(makeMind(PLAYER, eva));
  play(arena, 1);
  return { arena, eva, rest };
}

/** The slots of a fighter, each with the step in which it began, as in "1:1 10:6". */
function timeline(one) {
  const seen = [];
  let last = null;
  return {
    look(step) {
      if (one.slot !== last) seen.push(`${step}:${one.slot}`);
      last = one.slot;
    },
    get text() { return seen.join(' '); },
  };
}

// The controller

test('a light press is none, and only a firm one counts as held', () => {
  const pad = new Pad();
  const press = (state) => {
    pad.set(state);
    pad.step();
    return [pad.value('cross'), pad.held('cross'), pad.pressed('cross')];
  };
  assert.deepEqual(press({}), [0, false, false]);
  assert.deepEqual(press({ cross: 0.29 }), [0, false, false]);
  assert.deepEqual(press({ cross: 0.3 }), [0.3, false, false]);
  assert.deepEqual(press({ cross: 0.8 }), [0.8, false, false]);
  assert.deepEqual(press({ cross: 0.81 }), [0.81, true, true]);
  assert.deepEqual(press({ cross: 1 }), [1, true, false]);
  assert.deepEqual(press({}), [0, false, false]);
  assert.deepEqual(press({ CROSS: 1 }), [1, true, true]);
});

test('the cross of arrows moves like the stick, and either shoulder button does', () => {
  const pad = new Pad();
  const read = (state) => {
    pad.set(state);
    pad.step();
  };
  read({ lx: 0.1, ly: -0.05 });
  assert.deepEqual(pad.stick, [0.1, -0.05]);
  read({ lx: 0.5, left: 1, up: 1 });
  assert.deepEqual(pad.stick, [-1, -1]);
  read({ left: 1, right: 1 });
  assert.deepEqual(pad.stick, [-1, 0]);
  read({ rx: 0.4, ry: 1, r1: 1, l2: 1 });
  assert.deepEqual(pad.rightStick, [0.4, 1]);
  assert.ok(pad.held('lock') && pad.held('grab'));
  read({ l1: 1, r2: 1 });
  assert.ok(pad.held('lock') && !pad.pressed('lock') && pad.held('grab') && !pad.pressed('grab'));
  assert.equal(pad.value('nothing'), 0);
});

test('the motors stop after so many steps', () => {
  const pad = new Pad();
  const rumble = { large: 1, small: 0.5, frames: 3 };
  pad.shake(rumble);
  const seen = [];
  for (let i = 0; i < 5; i += 1) {
    pad.step();
    seen.push(pad.rumble === rumble);
  }
  assert.deepEqual(seen, [true, true, true, false, false]);
});

test('input files say what is held in which step', () => {
  const rules = parseInput('# a comment\n1-60 ly=-1\n\n50 Square L1=0.5 # and another\n55-58 ly=1\n10 2: cross\n');
  assert.deepEqual(padAt(rules, 0), {});
  assert.deepEqual(padAt(rules, 10), { ly: -1 });
  assert.deepEqual(padAt(rules, 10, 1), { cross: 1 });
  assert.deepEqual(padAt(rules, 50), { ly: -1, square: 1, l1: 0.5 });
  assert.deepEqual(padAt(rules, 55), { ly: 1 });
  for (const wrong of ['square', '10 nothing', '10 lx=far', '10', '10-x cross']) assert.throws(() => parseInput(`5 cross\n${wrong}`), /line 2/, wrong);
});

// Against the original, in two of its fights

/** `at`: `[x, y, z, degrees]` of each Eva 01, in the order of making. `others`: the same for others, by number. */
function situation(id, { sync, at, minds, others = {} }) {
  const story = startFight(id);
  while (story.battle?.phase === 'script') stepStory(story);
  const { arena } = story.battle;
  const evas = arena.fighters.filter(({ n }) => n === EVA01);
  const places = [...at.map((place, i) => [evas[i], place]), ...Object.entries(others).map(([n, place]) => [arena.find(Number(n), -1), place])];
  const put = () => places.forEach(([one, [x, y, z, yaw]]) => {
    one.setPosition([x, y, z]);
    one.setTurn(turnOfYaw(yaw * DEGREE));
  });
  minds.forEach((make, i) => evas[i].setMind(make(evas[i])));
  arena.dice.below = () => 1;
  for (const one of arena.fighters) {
    one.mindOff = true;
    one.setStance(0);
    one.forceIdle();
    one.slot = 0;
    one.setSync(sync, true);
  }
  put();
  for (let i = 0; i < SETTLE; i += 1) stepStory(story);
  put();
  arena.dice.seed(5);
  minds.forEach((make, i) => { evas[i].mindOff = false; });
  return { story, arena, evas };
}

function compare({ fight, input = '', steps, acts = {}, lines, ends, ...setting }) {
  const { story, arena, evas } = situation(fight, setting);
  const rules = parseInput(input);
  const seen = lines.map((_, i) => timeline(evas[i]));
  for (let t = 1; t <= steps; t += 1) {
    acts[t]?.(...evas);
    arena.pad.set(padAt(rules, t));
    stepStory(story);
    for (const { look } of seen) look(t);
  }
  assert.deepEqual(seen.map(({ text }) => text), lines);
  ends.forEach(([x, y, z, yaw, hp], i) => {
    const { position } = evas[i];
    near(Math.hypot(position[0] - x, position[1] - y, position[2] - z), 0, 0.5, `where ${i} stands (${position})`);
    near(Math.cos(evas[i].yaw - yaw), 1, 1e-4, `where ${i} looks`);
    assert.equal(evas[i].hp, hp);
  });
  return { arena, evas };
}

const player = (one) => makeMind(PLAYER, one);
const computer = (one) => new ComputerMind(one);
const HILL = { fight: 19, minds: [player], at: [[-8, 44, 31, 350]] };
const PAIR = { fight: 17, sync: 0.6 };

test('guard, steps to all sides, blows, a jump and many buttons at once', () => {
  compare({
    ...HILL,
    sync: 0.5,
    steps: 1100,
    input: `
      10-60 circle\n80-90 circle ly=-1\n150-160 circle lx=1\n220-230 circle ly=1\n290-300 circle lx=-1\n360-365 circle lx=0.6
      366-372 circle lx=0.95\n430-431 square\n520-521 cross\n620-640 triangle\n700-701 L2\n800-812 circle triangle
      820-830 square cross\n930-960 lx=1\n935-936 square\n1010-1020 circle L2 ly=-1`,
    lines: ['1:1 10:6 61:1 80:20 132:1 150:22 202:1 220:23 272:1 290:20 342:1 360:6 366:22 418:1 430:60 479:1 520:61 572:1 620:50 760:1 800:6 813:1 820:60 869:1 930:15 935:60 984:1 1010:62'],
    ends: [[898.5, 2, -368.1, -1.0472, 100]],
  });
});

test('the button in time makes three blows of one, and too early or too late does not', () => {
  const every = (period, button, last = 690) => {
    const lines = [];
    for (let t = 5; t <= last; t += period) lines.push(`${t}-${t + 1} ${button}`);
    return lines.join('\n');
  };
  const cases = [
    [0.65, every(23, 'square'), '1:1 5:60 157:1 166:60 318:1'],
    [0.45, every(31, 'square'), '1:1 5:60 51:1 67:60 113:1 129:60 175:1 191:60 237:1 253:60 299:1 315:60'],
    [1, every(5, 'square'), '1:1 5:60 309:1 310:60'],
    [1, every(12, 'square'), '1:1 5:60 50:1 53:60 98:1 101:60 146:1 149:60 194:1 197:60 242:1 245:60 290:1 293:60'],
    [1, every(5, 'cross'), '1:1 5:61'],
  ];
  for (const [sync, input, line] of cases) compare({ ...HILL, sync, steps: 320, input, lines: [line], ends: [] });
});

test('jumps as high as the button is pressed, with a turn in the air and a blow', () => {
  const { evas: [eva] } = compare({
    ...HILL,
    sync: 0.5,
    steps: 900,
    input: `
      10-11 triangle\n40-90 lx=1\n200-201 triangle=0.5\n230-260 ly=-1\n350-351 triangle=0.9 ly=-1\n360-420 lx=-1 ly=-1
      385-386 cross\n520-521 triangle lx=0.4\n560-561 square\n565-600 up right\n660-800 triangle`,
    lines: ['1:1 10:50 150:1 200:50 324:1 350:50 385:55 496:1 520:50 659:1 660:50 800:1'],
    ends: [[485.7, 44.3, -236.7, -0.17453, 100]],
  });
  assert.equal(eva.air, 0);
});

test('she walks round the one that she has locked on to', () => {
  compare({
    ...HILL,
    others: { 106: [0, 2, -700, 180] },
    sync: 0.6,
    steps: 500,
    input: '10-700 L1\n20-420 lx=1\n421-500 ly=-1',
    lines: ['1:1 20:17 421:15'],
    ends: [[-94.65, 44.27, -773.88, -2.24545, 100]],
  });
});

test('she wrestles, and strikes with the button for it', () => {
  compare({
    ...PAIR,
    minds: [player],
    at: [[0, 2, 0, 0], [0, 2, -165, 0]],
    steps: 700,
    input: '10-300 L2\n100-140 lx=1\n150-151 square\n330-331 circle\n420-690 L2\n520-521 cross',
    lines: ['1:1 10:100 55:102 150:115 270:1 330:6 332:1 420:100 515:1 520:61 571:1', '1:1 55:102 151:109 556:1'],
    ends: [[-0.6, 2, -54.8, 0, 85], [0, 2, -174.8, Math.PI, 85]],
  });
});

test('she pushes away who she holds, or lets go of the button', () => {
  const setting = { ...PAIR, minds: [player], at: [[0, 2, 0, 0], [0, 2, -165, 0]] };
  compare({
    ...setting,
    steps: 400,
    input: '10-400 L2\n120-121 cross\n171-172 triangle',
    lines: ['1:1 10:100 55:102 120:105 196:1', '1:1 55:102 120:106 208:1'],
    ends: [],
  });
  compare({
    ...setting,
    steps: 260,
    input: '10-150 L2\n110-111 triangle\n200-201 L2',
    lines: ['1:1 10:100 55:102 151:101 215:1', '1:1 55:102 184:101 248:1'],
    ends: [],
  });
});

const fall = (one) => {
  one.hurt(3);
  one.push = [0, 400, 300];
};

test('any button gets her up once she lies', () => {
  compare({
    ...PAIR,
    minds: [player],
    at: [[0, 2, 0, 0], [0, 2, -400, 0]],
    steps: 500,
    input: '100-101 L2\n120-160 lx=1\n170-171 cross\n200-201 square\n250-450 circle\n455-456 L1',
    acts: { 20: fall, 250: fall, 420: (one) => one.hurt(1) },
    lines: ['1:1 20:42 85:43 170:44 250:42 315:43 316:44 420:40 493:1'],
    ends: [[0, 2, -73.6, 0, 100]],
  });
});

test('she stands as weak as she is', () => {
  const hp = (points) => (one) => { one.hp = points; };
  compare({
    ...PAIR,
    minds: [player],
    at: [[0, 2, 0, 0], [0, 2, -400, 0]],
    steps: 400,
    input: '50-80 lx=1\n240-260 ly=-1',
    acts: { 20: hp(29), 120: hp(30), 200: hp(9), 320: hp(10) },
    lines: ['1:1 20:2 50:15 81:2 200:3 240:15 261:3'],
    ends: [[304.5, 2, -223.6, -0.20779, 10]],
  });
});

test('the computer goes there, turns, strikes and waits for one who lies', () => {
  const strike = (technique, options) => (_, other) => other.mind.startAttack('idle', technique, options);
  const there = { approach: true, face: true };
  compare({
    ...PAIR,
    minds: [player, computer],
    at: [[0, 2, 0, 0], [100, 2, -700, 90]],
    steps: 900,
    acts: {
      10: (one, other) => { other.mind.target = one; },
      11: strike(1, there),
      250: strike(0, {}),
      420: fall,
      470: strike(1, { ...there, delay: 60 }),
      700: strike(200, there),
    },
    lines: ['1:1 236:40 309:1 420:42 485:43 594:40 667:1', '1:1 12:10 198:1 199:61 251:1 471:10 496:1 557:61 609:1 701:10'],
    ends: [[-0.7, 2, 94.7, 0, 94], [7.8, 2, -25, 3.07074, 94]],
  });
});

test('the computer frees itself when it is held for long', () => {
  compare({
    ...PAIR,
    minds: [player, computer],
    at: [[0, 2, 0, 0], [0, 2, -160, 180]],
    steps: 600,
    input: '10-400 L2\n420-590 L2\n450-460 L1',
    lines: ['1:1 10:100 55:102 175:106 262:1 420:100 464:102 591:101', '1:1 55:102 174:105 250:1 464:102 583:115'],
    ends: [],
  });
});

// The common controls

test('whoever has the controls is the player, until another mind takes them', () => {
  const { arena, eva } = playing(0.5);
  assert.ok(arena.player === eva && eva.mind instanceof PlayerMind);
  eva.setMind(makeMind(200, eva));
  same(arena.player, null);
  const other = makeMind(2, eva);
  eva.setMind(other);
  same(arena.player, null);
  play(arena, 5, { ly: -1 });
  assert.equal(eva.state, STATE.idle);
  other.pad.set({ ly: -1 });
  other.pad.step();
  play(arena, 2);
  assert.equal(eva.state, STATE.walk);
});

test('she goes where the stick points, and runs when it is all the way out', () => {
  for (const [controls, slot, x, z] of [
    [{ ly: -1 }, 15, 0, -1], [{ ly: 1 }, 15, 0, 1], [{ lx: 1 }, 15, 1, 0], [{ left: 1 }, 15, -1, 0], [{ lx: 0.5, ly: 0.5 }, 10, Math.SQRT1_2, Math.SQRT1_2],
    [{ ly: -0.89 }, 10, 0, -1],
  ]) {
    const { arena, eva } = playing(0.5);
    play(arena, 60, controls);
    const { position: [toX, , toZ] } = eva;
    const way = Math.hypot(toX, toZ);
    assert.equal(eva.slot, slot, JSON.stringify(controls));
    assert.ok(way > 30);
    near(toX / way, x, 0.1, 'x');
    near(toZ / way, z, 0.1, 'z');
  }
  const { arena, eva } = playing(0.5);
  play(arena, 30, { lx: 0.2, ly: 0.2 });
  assert.equal(eva.state, STATE.idle);
});

test('a jump leans by three tenths, and is weaker with a light press', () => {
  const push = (controls) => {
    const { arena, eva } = playing(0.5);
    arena.pad.set(controls);
    arena.pad.step();
    eva.mind.think(1);
    return eva.push.map((part) => part / arena.cmn(0x14c));
  };
  push({ triangle: 1 }).forEach((part, i) => near(part, i === 1 ? 1 : 0, 1e-9, 'straight up'));
  near(push({ triangle: 0.5 })[1], 0.75, 1e-9, 'half a press');
  const along = push({ triangle: 1, lx: 1 });
  near(Math.hypot(...along), 1, 1e-9, 'its strength');
  near(along[0] / along[1], 0.3 / 0.7, 1e-9, 'its lean');
  const some = push({ triangle: 1, lx: 0.5 });
  near(some[0] / some[1], 0.15 / 0.85, 1e-9, 'half a lean');
});

test('no button helps her while another one holds her', () => {
  const { arena, eva, rest: [enemy] } = playing(0.5, { n: EVA01, side: ENEMY, id: 1, z: -120 });
  enemy.grab(HOLD.wrestling);
  play(arena, 2);
  assert.ok(enemy.seize(eva));
  play(arena, 40, { circle: 1, square: 1, ly: -1 }, () => enemy.hold());
  assert.ok(eva.holder === enemy && eva.state === STATE.hold);
});

test('a blow shakes the controller, the harder the longer', () => {
  const { arena, eva } = playing(0.5);
  const { mind } = eva;
  mind.onHitTaken({ result: RESULT.ignored, raw: 100 });
  assert.equal(arena.pad.rumble, null);
  const shaken = [1, 1000].map((raw) => {
    mind.onHitTaken({ result: RESULT.hit, raw });
    return arena.pad.rumble;
  });
  assert.ok(shaken[0].frames > 0 && shaken[1].large >= shaken[0].large && shaken[1].frames >= shaken[0].frames);
});

// Locking on

const SPOTS = [{ n: 106, side: ENEMY, x: -150, z: -500 }, { n: 105, side: ENEMY, x: 40, z: -900 }, { n: 104, side: FRIEND, z: -200 }];

test('she locks on to who is most in front, and never to a friend', () => {
  const { arena, eva, rest: [near106, far105] } = playing(0.5, ...SPOTS);
  const { mind: { lockOn } } = eva;
  play(arena, 1, { l1: 1 });
  same(lockOn.target, far105);
  play(arena, 1);
  assert.ok(lockOn.target === null && !lockOn.active);
  far105.die();
  play(arena, 1, { r1: 1 });
  same(lockOn.target, near106);
  play(arena, 1);
  near106.away = true; // the angel of fights 5 and 6, before it is seen
  play(arena, 1, { r1: 1 });
  assert.equal(lockOn.target, null);
  assert.deepEqual([arena.fighters.includes(near106), arena.present.includes(near106)], [true, false]);
});

test('the right stick changes the target, once for each push', () => {
  const { arena, eva, rest: [left, ahead] } = playing(0.5, ...SPOTS, { n: 107, side: ENEMY, x: 700, z: -900 });
  const { lockOn } = eva.mind;
  play(arena, 5, { l1: 1 });
  same(lockOn.target, ahead);
  const seen = new Set();
  play(arena, 10, { l1: 1, rx: 1 }, () => seen.add(lockOn.target.n));
  assert.deepEqual([...seen], [107]);
  play(arena, 2, { l1: 1 });
  play(arena, 2, { l1: 1, rx: -1 });
  assert.notEqual(lockOn.target.n, 107);
  play(arena, 2, { l1: 1 });
  play(arena, 2, { l1: 1, rx: 0.3, ry: 1 });
  assert.ok(lockOn.target === left, `${lockOn.target.n}`);
});

test('if nobody was there, a push of the right stick still finds one', () => {
  const { arena, eva, rest: [behind] } = playing(0.5, { n: 106, side: ENEMY, z: 500 });
  const { lockOn } = eva.mind;
  play(arena, 5, { l1: 1 });
  assert.ok(lockOn.target === null && lockOn.active);
  play(arena, 1, { l1: 1, ry: 1 });
  same(lockOn.target, behind);
});

test('the target is lost when it dies or goes, but not after the end of the fight', () => {
  for (const [change, isLost] of [
    [(one) => one.die(), true],
    [(one) => { one.gone = true; }, true],
    [(one, arena) => { one.die(); arena.fight = { result: 1 }; }, false],
  ]) {
    const { arena, eva, rest: [enemy] } = playing(0.5, { n: 106, side: ENEMY, z: -500 });
    play(arena, 3, { l1: 1 });
    same(eva.mind.lockOn.target, enemy);
    change(enemy, arena);
    play(arena, 3, { l1: 1 });
    assert.equal(eva.mind.lockOn.target === null, isLost);
  }
});

test('with a target she keeps her eyes on it and walks sideways and back', () => {
  const { arena, eva, rest: [enemy] } = playing(0.5, { n: 106, side: ENEMY, z: -500 });
  for (const [controls, slot] of [[{ lx: 0.7 }, 12], [{ lx: -1 }, 16], [{ ly: 1 }, 13], [{ ly: -0.5 }, 10]]) {
    play(arena, 20, { l1: 1, ...controls });
    assert.equal(eva.slot, slot, JSON.stringify(controls));
    near(eva.mind.lockOn.target.n, 106, 0, 'the target');
    const [x, , z] = eva.position;
    near(eva.yaw, Math.atan2(x - enemy.position[0], z - enemy.position[2]), 0.06, 'where she looks');
  }
});

// Points to go to

test('one point comes after the other, and then a look at somebody', () => {
  const { arena, members: [eva, friend] } = arenaWith({ n: EVA01 }, { n: 104, x: 600 });
  const { mind } = eva;
  assert.ok(mind instanceof QueueMind && mind.keeps);
  assert.ok(eva.walkTo([0, 0, -200], { near: 20, run: true }));
  mind.addPoint([200, 0, -200], { radius: 20 });
  mind.faceCharacter(friend);
  assert.ok(eva.walks);
  const slots = timeline(eva);
  let steps = 0;
  play(arena, 900, {}, (step) => {
    slots.look(step);
    if (eva.walks) steps = step;
  });
  assert.match(slots.text, /^\d+:15 \d+:10 \d+:1$/);
  assert.ok(steps > 50 && !eva.walks);
  near(Math.hypot(eva.position[0] - 200, eva.position[2] + 200), 0, 40, 'the last point');
  assert.ok(!mind.faces);
  near(eva.yaw, Math.atan2(eva.position[0] - 600, eva.position[2]), 0.05, 'where she looks');
});

test('it follows somebody, and forgets who is gone', () => {
  const { arena, members: [eva, friend] } = arenaWith({ n: EVA01 }, { n: 104, x: 600 });
  eva.mind.addFollow(friend, { offset: [0, 0, 100], run: true });
  play(arena, 200);
  near(eva.position[0], 600, 60, 'x');
  assert.ok(eva.walks, 'without a radius it never ends');
  friend.setPosition([0, 0, 0]);
  play(arena, 100);
  assert.ok(eva.position[0] < 400);
  eva.mind.faceCharacter(friend);
  friend.gone = true;
  play(arena, 1);
  assert.ok(!eva.walks && !eva.mind.faces);
});

test('a turn without a point goes to that angle', () => {
  const { arena, members: [eva] } = arenaWith({ n: EVA01 });
  eva.mind.faceAngle(100 * DEGREE);
  play(arena, 30);
  near(eva.yaw, 100 * DEGREE, DEGREE, 'where she looks');
  assert.ok(!eva.mind.faces);
});

// The computer

function thinking(Kind, ...others) {
  const { arena, members: [one, ...rest] } = arenaWith({ n: EVA01, side: ENEMY }, ...others);
  one.setSync(0.6, true);
  one.setMind(new Kind(one));
  return { arena, one, mind: one.mind, rest };
}

test('states follow one another a step later, and the last word has the one that ends', () => {
  const { arena, mind } = thinking(ComputerMind);
  const seen = [];
  const say = (word) => () => seen.push(word);
  Object.assign(mind.states, {
    first: { enter: say('first'), update: say('.'), exit: say('no more') },
    second: { enter: () => { seen.push('second'); mind.setState('first'); }, update: say(':') },
    third: { exit: () => mind.setState('second') },
  });
  mind.setState('first');
  mind.stage = 4;
  assert.equal(seen.length, 0);
  play(arena, 2);
  mind.setState('third');
  assert.equal(mind.stage, 0);
  play(arena, 1);
  mind.setState('idle');
  play(arena, 3);
  assert.deepEqual(seen, ['first', '.', '.', 'no more', 'second', ':', ':', ':']);
  assert.ok(mind.state === 'second' && mind.nextState === null);
});

test('it finds the nearest enemy, and the attacks that reach him', () => {
  const { arena, one, mind, rest: [friend, enemy] } = thinking(
    ComputerMind, { n: 104, side: ENEMY, z: -200 }, { n: 105, z: -300 }, { n: 106, z: 900 },
  );
  same(mind.nearestEnemy(), enemy);
  assert.deepEqual(mind.others(({ side }) => side === ENEMY).map(({ n }) => n), [friend.n]);
  one.setPosition([0, 2, 0]);
  enemy.setPosition([0, 2, -300]);
  assert.equal(mind.distanceTo(enemy), 300);
  near(mind.angleTo(enemy), 0, 1e-3, 'straight ahead');
  enemy.setPosition([-300, 2, 0]);
  near(mind.angleTo(enemy), Math.PI / 2, 1e-3, 'on its left');
  const motions = [...arena.attacksOf(EVA01).values()];
  const { near: from, far, direction } = mind.motionOf(0);
  const at = (distance, angle) => {
    enemy.setPosition([-Math.sin(angle) * distance, 2, -Math.cos(angle) * distance]);
    return mind.usableAttacks(enemy).map((i) => motions[i].motionId);
  };
  assert.ok(at((from + far) / 2, direction).includes(60));
  assert.ok(!at(far + 1, direction).includes(60));
  assert.ok(!at((from + far) / 2, direction + Math.PI).includes(60));
  one.air = 2;
  assert.ok(at((from + far) / 2, direction).every((i) => i > 0));
});

test('its attack ends if the target is lost, and the next state hears of it', () => {
  const { arena, mind, rest: [enemy] } = thinking(ComputerMind, { n: 105, z: -900 });
  const stages = [];
  mind.states.after = { update: () => stages.push(mind.stage) };
  mind.target = enemy;
  mind.startAttack('after', 0, { approach: true, face: true });
  play(arena, 5);
  assert.ok(mind.walks && mind.state === 'attack');
  enemy.die();
  play(arena, 2);
  assert.ok(mind.target === null && mind.state === 'idle', 'it was told to do nothing');
  mind.startAttack('after', 0);
  play(arena, 2);
  assert.deepEqual(stages, [100]);
});

test('a duel: it gets out of the way, and strikes at one who only guards', () => {
  const { arena, one, mind, rest: [eva] } = thinking(DuelMind, { n: EVA01, id: 1, z: -140 });
  eva.setTurn(turnOfYaw(Math.PI));
  play(arena, 3);
  same(mind.target, eva);
  eva.attack(0);
  const seen = new Set();
  play(arena, 40, {}, () => seen.add(one.state));
  assert.ok(seen.has(STATE.step) || seen.has(STATE.walk), [...seen].join());
  play(arena, 90);
  one.setPosition([0, 2, 0]);
  play(arena, 200, {}, () => {
    eva.guard();
    seen.add(one.state);
  });
  assert.ok(seen.has(STATE.attack), [...seen].join());
});

test('a helper goes to the angel, and complains after three blows', () => {
  const { arena, members: [helper, eva] } = arenaWith({ n: 104, z: 1500 }, { n: EVA01, x: 300, z: 1500 }, { n: 201, side: ENEMY });
  const said = [];
  arena.fight = { result: 0, speech: { say: (line) => said.push(line) } };
  arena.draw = () => 0;
  helper.setMind(new HelperMind(helper));
  const { mind } = helper;
  play(arena, 2);
  assert.ok(mind.target.n === 201 && mind.eva === eva && mind.state === 'roam');
  play(arena, 305);
  assert.ok(mind.walks);
  const before = helper.position[2];
  play(arena, 60);
  assert.ok(helper.position[2] < before - 50, 'it runs there');
  for (const attacker of [eva, mind.target, eva]) mind.onHitTaken({ attacker });
  assert.equal(said.length, 0);
  mind.onHitTaken({ attacker: eva });
  mind.onHitTaken({ attacker: eva });
  assert.deepEqual(said.map(({ voice, line }) => [voice, line]), [[141, 147]]);
});

test('numbers without a class yet have no mind', () => {
  const { members: [eva] } = arenaWith({ n: EVA01 });
  assert.deepEqual([1, 101, 200].map((id) => makeMind(id, eva).constructor), [PlayerMind, DuelMind, QueueMind]);
  assert.equal(makeMind(9999, eva), null);
});
