// How the bodies in a fight move, against numbers that were measured in the original program with the same clips
// (specs/body.md 13). No place and no minds: the tests ask for what a mind would ask for.
import assert from 'node:assert/strict';
import test from 'node:test';

import { Arena } from '../engine/battle/arena.mjs';
import { MassPoint } from '../engine/battle/body.mjs';
import { Sign } from '../engine/battle/cast/sign.mjs';
import { FightObject, SoftObject, turnOfBox } from '../engine/battle/object.mjs';
import { Dice } from '../engine/battle/random.mjs';
import { HOLD, STATE } from '../engine/battle/states.mjs';
import { turned, turnOfYaw } from '../engine/battle/turns.mjs';
import { readAttacks, readCharacters, readCommon } from '../formats/parameters.mjs';
import { createAssets, readData } from './assets.mjs';

const EVA01 = 101;
const FRIEND = 1;
const ENEMY = 2;
const DEGREE = Math.PI / 180;
const assets = createAssets();
const TABLES = [['chrparam', readCharacters], ['atkparam', readAttacks], ['cmnparam', readCommon]];

/** An arena whose sync rates don't waver. */
function arenaWith(...cast) {
  const arena = new Arena({ assets, random: () => 0.5, seed: 5 });
  arena.dice.below = () => 1;
  const members = cast.map(({ x = 0, y = 0, z = 0, ...options }) => {
    arena.make({ set: 1, side: FRIEND, ...options });
    arena.current.move({ x, y, z });
    return arena.current;
  });
  run(arena, 90);
  return { arena, members };
}

/** The rates in the program wavered too, and were a little above the round numbers. */
function eva01(sync) {
  const { arena, members: [eva] } = arenaWith({ n: EVA01 });
  eva.setSync(sync + 0.001, true);
  run(arena, 1);
  return { arena, eva };
}

/** Steps with a look at each: `look(step)`. */
function run(arena, steps, look = () => {}) {
  for (let step = 0; step < steps; step += 1) {
    arena.update();
    look(step);
  }
}

/** The first and the last step in which something is so. */
function span(arena, steps, isSo) {
  const found = [];
  run(arena, steps, (step) => { if (isSo()) found.push(step); });
  return [found[0], found.at(-1)];
}

const near = (value, wanted, most, what) => assert.ok(Math.abs(value - wanted) <= most, `${what}: ${value} instead of ${wanted}`);

// The tables

test('the tables have all their lines', () => {
  const characters = assets.traits().data;
  assert.equal(characters.size, 77);
  const { hpMax, weight, turnSpeed, carries, flying } = characters.get(EVA01);
  assert.deepEqual([hpMax, weight, carries, flying], [100, 180, false, false]);
  near(turnSpeed, 10 * DEGREE, 1e-6, 'turning');
  const attacks = assets.attacks().data;
  assert.equal([...attacks.values()].reduce((sum, motions) => sum + motions.size, 0), 90);
  const punch = attacks.get(EVA01).get(60);
  assert.ok(punch.attacks.size > 1 && punch.far > punch.near);
  near(assets.common().data(0x74), 60, 60, 'a common value');
});

test('a damaged table is refused, whatever is wrong with it', () => {
  for (const [name, read] of TABLES) {
    const data = Uint8Array.from(readData(`prm/${name}.hpd`));
    for (const size of [0, 3, 0x23, 0x40, data.length - 5]) assert.throws(() => read(data.slice(0, size)), name);
    for (const at of [0, 4, 8, 0x1c]) {
      const broken = data.slice();
      broken[at] ^= 0xff;
      assert.throws(() => read(broken), `${name} at ${at}`);
    }
    for (let at = 0; at < 0x60; at += 1) {
      const broken = data.slice();
      broken[at] = 0xff;
      try {
        read(broken);
      } catch (error) {
        assert.ok(error instanceof Error && !(error instanceof TypeError), `${name} at ${at}: ${error}`);
      }
    }
  }
});

test('of two characters, motions or attacks with the same number the first counts', () => {
  const data = Uint8Array.from(readData('prm/atkparam.hpd'));
  const view = new DataView(data.buffer);
  const u32 = (at) => view.getUint32(at, true);
  const [characters, motions, attacks] = [0, 1, 2].map((i) => u32(u32(0x1c) + i * 0x10 + 0xc));
  const usual = readAttacks(data);
  // The second of each kind gets the number of the first.
  const entry = u32(0x20);
  const [first, second] = [u32(entry), u32(entry + 0xc)];
  view.setUint32(entry + 0xc, first, true);
  assert.deepEqual(readAttacks(data).get(first), usual.get(first));
  view.setUint32(entry + 0xc, second, true);

  const at = Array.from({ length: usual.size }, (_, i) => entry + i * 0xc).find((one) => u32(one) === EVA01);
  const motion = motions + u32(characters + u32(at + 8) * 0x10 + 0xc) * 0x1c;
  const attack = attacks + u32(motion + 0x18) * 0x1c;
  const eva = usual.get(EVA01);
  const [one, other] = eva.keys();
  const [blow, next] = eva.get(one).attacks.keys();
  assert.deepEqual([motion, motion + 0x1c, attack, attack + 0x1c].map((place) => view.getUint16(place, true)), [one, other, blow, next]);
  view.setUint16(motion + 0x1c, one, true);
  view.setUint16(attack + 0x1c, blow, true);
  eva.delete(other);
  eva.get(one).attacks.delete(next);
  assert.deepEqual(readAttacks(data).get(EVA01), eva);
});

test('the dice are a Mersenne twister', () => {
  const dice = new Dice(5489);
  let last;
  for (let i = 0; i < 10000; i += 1) last = dice.next();
  assert.equal(last, 4123659995);
  const counts = [0, 0, 0];
  for (let i = 0; i < 3000; i += 1) counts[dice.below(3)] += 1;
  assert.ok(counts.every((count) => count > 900));
  assert.deepEqual([dice.below(1), dice.below(0)], [0, 0]);
});

// The mass point

test('a mass point falls, rests and bounces', () => {
  const point = new MassPoint({ mass: 180, friction: { still: 0.5, sliding: 0.5 } });
  for (let i = 0; i < 60; i += 1) point.step();
  near(point.velocity[1], -9.78, 0.03, 'speed after a second');
  point.bounce();
  near(point.velocity[1], 4.89, 0.02, 'speed after the bounce');
  const sled = new MassPoint({ mass: 100, friction: { still: 0.5, sliding: 0.5 } });
  sled.contact = true;
  sled.push([200, 0, 0]);
  sled.step();
  near(sled.velocity[0], 2, 1e-6, 'speed after a push');
  let steps = 1;
  for (; Math.hypot(...sled.velocity) > 0 && steps < 100; steps += 1) sled.step();
  near(steps, 2 / (0.5 * 9.80665) * 60, 3, 'steps until it lies still');
});

// Eva 01, by her sync rate

test('jumps', () => {
  const cases = [[0.5, 1, 4.837, 123.3, 90], [0.5, 0.825, 3.962, 83.3, 79], [0.5, 0.675, 3.212, 55.3, 70], [0.5, 0.655, 3.112, 52, 68], [0.3, 1, null, 97, null], [0.9, 1, null, 152.7, null]];
  for (const [sync, factor, speed, top, down] of cases) {
    const { arena, eva } = eva01(sync);
    const kind = sync < arena.cmn(0x4c) ? 2 : sync < arena.cmn(0x50) ? 0 : 1;
    const force = arena.cmn({ 2: 0x148, 0: 0x14c, 1: 0x150 }[kind]);
    assert.ok(eva.jump(kind));
    eva.push = [0, force * factor, 0];
    let [first, highest, landed] = [null, 0, null];
    run(arena, 240, (step) => {
      if (eva.airborne) first ??= eva.velocity[1];
      else if (first !== null) landed ??= step;
      highest = Math.max(highest, eva.position[1] - 2);
    });
    const name = `sync ${sync}, force ${force * factor}`;
    if (speed) near(first, speed, 0.001, `${name}: speed`);
    near(highest, top, 0.1, `${name}: top`);
    if (down) near(landed, down, 1, `${name}: landing`);
    assert.deepEqual([eva.state, eva.air], [STATE.idle, 0]);
  }
});

test('steps to the side can not be hit in their middle', () => {
  for (const [long, sync, from, to, idle] of [[false, 0.3, 9, 34, 68], [false, 0.5, 7, 26, 52], [true, 0.8, 7, 44, 110], [true, 1, 7, 42, 106]]) {
    const { arena, eva } = eva01(sync);
    assert.ok(eva.step(0, long));
    let back = null;
    const [first, last] = span(arena, 130, () => eva.invincible);
    assert.deepEqual([first, last], [from, to], `sync ${sync}`);
    const again = eva01(sync);
    again.eva.step(0, long);
    run(again.arena, 130, (step) => { if (again.eva.state === STATE.idle) back ??= step; });
    assert.equal(back, idle, `sync ${sync}: idle`);
  }
});

test('a punch strikes in its middle, and three in a row are one clip', () => {
  for (const [sync, from, to] of [[0.5, 34, 41], [1, 31, 37]]) {
    const { arena, eva } = eva01(sync);
    assert.ok(eva.attack(0));
    assert.deepEqual(span(arena, 45, () => eva.attackBits !== 0), [from, to], `sync ${sync}`);
  }
  const { arena, eva } = eva01(0.55);
  eva.attack(0);
  const seen = new Set();
  const [, last] = span(arena, 200, () => {
    if (eva.chainWindow > 0) [eva.chainWait, eva.chainWindow] = [-1, -1]; // the button comes in time
    if (eva.attackBits) seen.add(eva.attackRecord().id);
    return eva.state === STATE.attack;
  });
  assert.equal(last + 1, 113);
  assert.deepEqual([...seen], [0, 1, 2]);
});

test('without the button the punches end after the first', () => {
  const { arena, eva } = eva01(0.55);
  eva.attack(0);
  const [, last] = span(arena, 200, () => eva.state === STATE.attack);
  assert.ok(last < 80, `${last}`);
});

test('a hard blow throws her on her back, and she gets up when asked', () => {
  const { arena, eva } = eva01(0.5);
  assert.equal(eva.hurt(3), 3);
  const half = 1000 * Math.SQRT1_2;
  eva.push = [0, half, half];
  let [speed, landed, lies] = [null, null, null];
  run(arena, 130, (step) => {
    if (step === 1) speed = eva.velocity[1];
    if (step > 1 && !eva.airborne) landed ??= step;
    if (eva.slot === 43) lies ??= step;
  });
  near(speed, 3.76, 0.2, 'speed');
  near(landed, 78, 1, 'landing');
  near(lies, 96, 1, 'lying');
  assert.equal(eva.state, STATE.down);
  assert.ok(eva.position[2] > 100, 'she flew in the direction of the blow');
  assert.ok(!eva.walk(0, 0) && eva.getUp());
  run(arena, 2);
  assert.ok(eva.state === STATE.getUp && eva.ignoresHit(null, { ignoreInvincible: false }, 1));
  run(arena, 200);
  assert.equal(eva.state, STATE.idle);
});

test('she dies when her points are gone', () => {
  const { arena, eva } = eva01(0.5);
  eva.loseHp(40);
  assert.deepEqual([eva.hp, eva.death], [60, null]);
  eva.loseHp(60.5);
  assert.equal(eva.hp, 0);
  let over = null;
  run(arena, 200, (step) => { if (eva.death.over) over ??= step; });
  assert.deepEqual([eva.state, eva.slot], [STATE.dying, 45]);
  near(over, 157, 1, 'the end of the fall');
  assert.ok(!eva.gone, 'she stays where she lies');
});

test('she turns ten degrees in a step, and stands still meanwhile', () => {
  const { arena, eva } = eva01(0.5);
  const before = [...eva.position];
  eva.turnToward(0, turnOfYaw(90 * DEGREE));
  const angles = [];
  run(arena, 12, () => {
    eva.walk(0, 0);
    angles.push(Math.round(eva.yaw / DEGREE));
    if (angles.length === 4) near(Math.hypot(eva.position[0] - before[0], eva.position[2] - before[2]), 0, 0.01, 'her feet');
  });
  assert.deepEqual(angles, [10, 20, 30, 40, 50, 60, 70, 80, 90, 90, 90, 90]);
});

test('the faster she is, the higher her sync rate', () => {
  const way = (sync) => {
    const { arena, eva } = eva01(sync);
    run(arena, 60, () => eva.walk(0, 1));
    return -eva.position[2];
  };
  const [slow, middle, fast] = [0.2, 0.55, 1.2].map(way);
  assert.ok(slow < middle && middle < fast, `${slow} ${middle} ${fast}`);
});

test('her sync rate goes to its goal slowly, and can be stopped', () => {
  const { arena, eva } = eva01(0.5);
  const shown = eva.syncShown();
  eva.setSync(0.55);
  assert.equal(eva.syncShown(), shown);
  run(arena, 30);
  assert.ok(eva.sync > shown && eva.sync < 0.51);
  eva.syncRuns = false;
  const goal = eva.syncTarget;
  eva.addSync(0.1, 1);
  assert.equal(eva.syncTarget, goal);
});

// Two and more

test('the word of a fight gives her other clips', () => {
  // Read out of the original's functions for the slots 0 to 119 (0x2f8820, 0x30fda0, 0x3109e0, 0x310850, 0x3105b0, 0x310440, 0x310e70)
  const OTHERS = {
    vspiano: { 69: 507 },
    bacillus: { 43: 515, 47: 516, 48: 517, 90: 518, 91: 519, 102: 520, 103: 521, 104: 522 },
    sword: { 100: 523, 102: 524, 105: 525, 106: 526, 107: 527, 108: 528, 116: 510, 117: 511 },
    katsuragi: { 105: 532, 108: 529, 109: 530, 110: 531 },
    otsufinal: { 100: 533, 101: 535, 102: 534, 115: 536 },
    bowling: { 67: 503, 68: 504, 69: 505, 70: 506 },
  };
  const slots = Array.from({ length: 120 }, (_, slot) => slot);
  for (const [word, others] of Object.entries(OTHERS)) {
    const { members: [eva] } = arenaWith({ n: EVA01, words: new Set([word]) });
    assert.deepEqual(slots.map((slot) => eva.fileOf(slot)), slots.map((slot) => others[slot] ?? slot), word);
  }
  const { members: [eva] } = arenaWith({ n: EVA01, words: new Set(['fork']) });
  assert.deepEqual([54, 55, 56, 60, 61, 62, 79, 80, 102].map((slot) => eva.fileOf(slot)), [54, 0, 0, 501, 502, 0, 79, 0, 0]);
});

test('who wrestles keeps the distance of the one who is held', () => {
  const { arena, members: [eva, enemy] } = arenaWith({ n: EVA01 }, { n: 106, side: ENEMY, z: -120 });
  assert.ok(eva.grab(HOLD.wrestling));
  run(arena, 2);
  assert.ok(eva.grabbing && eva.seize(enemy));
  assert.ok(enemy.holder === eva);
  run(arena, 40, () => eva.hold());
  assert.ok(enemy.partner === eva && eva.partner === enemy);
  assert.deepEqual([eva.slot, enemy.slot], [102, 102]);
  near(Math.hypot(eva.position[0] - enemy.position[0], eva.position[2] - enemy.position[2]), enemy.holdDistance, 0.5, 'distance');
  assert.ok(eva.rideAttack(3));
  run(arena, 2);
  assert.ok(eva.held === null && enemy.holder === null);
  assert.deepEqual([eva.slot, enemy.slot], [105, 106]);
});

test('two can not stand in each other', () => {
  const { arena, members: [eva, enemy] } = arenaWith({ n: EVA01 }, { n: 106, side: ENEMY, z: -400 });
  run(arena, 150, () => eva.walk(0, 1));
  assert.ok(Math.hypot(eva.position[0] - enemy.position[0], eva.position[2] - enemy.position[2]) > 60);
  assert.ok(eva.hull.touch(enemy.hull) === null);
});

test('who was just made is not seen and pushes nobody before the script has gone on', () => {
  const { arena, members: [eva] } = arenaWith({ n: EVA01 });
  const before = [...eva.position];
  assert.ok(arena.make({ n: 106, side: ENEMY }));
  const enemy = arena.current;
  arena.update();
  assert.ok(!enemy.visible && enemy.age === 0);
  assert.deepEqual(eva.position, before);
  enemy.move({ x: 300 });
  arena.update();
  assert.ok(enemy.visible && enemy.age === 1);
  assert.deepEqual([eva.position, enemy.position[0]], [before, 300]);
});

test('one that is gone is forgotten by all', () => {
  const { arena, members: [eva, enemy] } = arenaWith({ n: EVA01 }, { n: 106, side: ENEMY, z: -120 });
  eva.grab(HOLD.wrestling);
  run(arena, 2);
  eva.seize(enemy);
  eva.remember(enemy, 1, 100);
  enemy.gone = true;
  run(arena, 100);
  assert.ok(eva.held === null && !arena.fighters.includes(enemy));
  assert.deepEqual([eva.holdType, eva.hitMemory.length], [0, 0]);
});

test('those with the same number share their points below 300, the others do not', () => {
  const { members: [one, other] } = arenaWith({ n: 106 }, { n: 106, id: 2, x: 500 });
  one.hp -= 10;
  assert.equal(other.hp, one.hp);
  const { members: [thing, copy] } = arenaWith({ n: 325 }, { n: 325, id: 2, x: 500 });
  thing.hp -= 1;
  assert.equal(copy.hp, thing.hp + 1);
});

test('things fall and lie, soft ones tilt', () => {
  const things = [...assets.traits().data.keys()].filter((n) => n > 300 && n !== 303);
  for (const n of things) {
    const { arena, members: [thing] } = arenaWith({ n, y: 150, side: 0 });
    assert.ok(thing.gone || thing instanceof FightObject, `${n}`);
    if (thing.gone) continue;
    run(arena, 300);
    assert.ok(thing.position.every(Number.isFinite), `${n} is somewhere`);
    if (!(thing instanceof Sign)) assert.equal(thing instanceof SoftObject, thing.rec.springK > 0, `${n}`);
    if (!thing.fixed && !thing.flyer) assert.ok(thing.position[1] < 60, `${n} lies at ${thing.position[1]}`);
  }
});

test('a bent box is turned as in the original', () => {
  // the mask of fight 19 as it comes off: its corners, and the axes of its matrix in the next step
  const turn = turnOfBox([0.535199, -0.840115, 0.088138], [0.468628, 0.845631, -0.255531]);
  turned(turn, [0, 1, 0]).forEach((part, i) => near(part, [0.878931, -0.475373, 0.03875][i], 1e-4, 'y'));
  turned(turn, [0, 0, 1]).forEach((part, i) => near(part, [-0.468628, -0.845631, 0.255532][i], 1e-4, 'z'));
});

test('everybody who can fight stands for a while in every state it has a clip for', () => {
  const fighters = [...assets.traits().data.keys()].filter((n) => n < 300 || n === 303);
  for (const n of fighters) {
    const { arena, members: [one] } = arenaWith({ n, side: ENEMY });
    if (one.gone) continue;
    for (const ask of [() => one.walk(0, 1), () => one.step(1, true), () => one.attack(0), () => one.hurt(1), () => one.hurt(3), () => one.getUp(), () => one.die()]) {
      ask();
      run(arena, 40);
      assert.ok([...one.position, one.yaw].every(Number.isFinite), `${n}`);
    }
  }
});
