// Blows, guarding, catching and throwing, against numbers that were measured in the original program with the same
// places, orders and sync rates (specs/combat.md). No minds: the tests ask for what a mind would ask for.
import assert from 'node:assert/strict';
import test from 'node:test';

import { Arena } from '../engine/battle/arena.mjs';
import { RESULT, meetingPoint } from '../engine/battle/combat.mjs';
import { middleOfHands, whatToGrab } from '../engine/battle/hold.mjs';
import { STATE } from '../engine/battle/states.mjs';
import { turnOfYaw } from '../engine/battle/turns.mjs';
import { HIT, Solids } from '../formats/hits.mjs';
import { createAssets } from './assets.mjs';

const EVA01 = 101;
const EVA00 = 104;
const BOSS = 107;
const FRIEND = 1;
const ENEMY = 2;
const [PUNCH, KICK, SPECIAL] = [0, 1, 2];
const [AIR_PUNCH, AIR_KICK] = [0, 1];
const LIFT = 1;
const WRESTLE = 2;
const HIGHER = 1; // the jump of a sync rate from 0.6
const SETTLE = 90;
const assets = createAssets();

/** `cast`: `{ n, side, at: [x, z], yaw }`. The first looks along -z, all stand still, nobody has a mind. */
function arenaWith(sync, ...cast) {
  const arena = new Arena({ assets, random: () => 0.5, seed: 5 });
  arena.dice.below = () => 1;
  const hits = [];
  const sounds = [];
  arena.audio = { effect: ({ n }) => sounds.push(n) };
  const members = cast.map(({ n, side = 0, words = [] }, i) => {
    arena.make({ n, set: 1, side, words: new Set(words) });
    const { current } = arena;
    current.move({ x: 900 * i, y: 0, z: 900 * i });
    current.onHitGiven = function given(hit) {
      hits.push(hit);
      return Object.getPrototypeOf(this).onHitGiven.call(this, hit);
    };
    return current;
  });
  run(arena, SETTLE);
  members.forEach((one, i) => {
    const { at: [x, z] = [0, 0], yaw = 0 } = cast[i];
    one.setPosition([x, one.position[1], z]);
    one.setTurn(turnOfYaw(yaw));
    one.mindOff = true;
  });
  // The rates in the program wavered, and were a little above the round numbers
  members[0].setSync?.(Math.min(sync + 0.001, 1), true);
  hits.length = 0;
  sounds.length = 0;
  return { arena, members, hits, sounds };
}

const facing = (n, distance, side = ENEMY) => ({ n, side, at: [0, -distance], yaw: Math.PI });

/** `ask(step)` before each step. */
function run(arena, steps, ask = () => {}) {
  for (let step = 0; step < steps; step += 1) {
    ask(step);
    arena.update();
  }
}

// Whole characters are never compared with `equal`: a failure would print all they are connected with
const near = (value, wanted, most, what) => assert.ok(Math.abs(value - wanted) <= most, `${what}: ${value} instead of ${wanted}`);

/** How a pad would go on: one more of the same as soon as there is a window for it. */
function goOn(one, n) {
  if (one.chainWindow <= 0) one.attack(n);
  else if (one.technique === n) [one.chainWait, one.chainWindow] = [-1, -1];
}

/** One blow of a technique against 104, who gets the points and the state back. */
function blow(sync, technique, distance = 130) {
  const { arena, members: [eva, other], hits, sounds } = arenaWith(sync, { n: EVA01, side: FRIEND }, facing(EVA00, distance));
  let first = null;
  let up = null;
  run(arena, 260, (step) => {
    if (step === 0) eva.attack(technique);
    if (first === null && hits.length) first = step - 1;
    if (first !== null && up === null && other.state === STATE.idle && step > first + 2) up = step - 1;
  });
  return { first, stood: up - first, hit: hits[0], lost: other.hpMax - other.hp, sounds, count: hits.length };
}

// What is measured in steps from the request on
const POINTS = [
  { sync: 0.2, punch: [62, 1], kick: [65, 1], special: [88, 3] },
  { sync: 0.431, punch: [33, 2], kick: [34, 2], special: [46, 5] },
  { sync: 0.6, punch: [34, 3], kick: [36, 3], special: [47, 7] },
  { sync: 1, punch: [31, 4], kick: [33, 4], special: [44, 9] },
];

test('the sync rate decides about the points and when a blow lands', () => {
  for (const { sync, punch, kick, special } of POINTS) {
    for (const [technique, [step, points]] of [[PUNCH, punch], [KICK, kick], [SPECIAL, special]]) {
      const { first, hit, lost, count } = blow(sync, technique, technique === SPECIAL ? 125 : 130);
      const what = `technique ${technique} at ${sync}`;
      near(first, step, 1, `${what} lands in step`);
      assert.deepEqual([hit.result, hit.blow, hit.real, hit.raw], [RESULT.hit, 1, points, points], what);
      assert.equal(lost, points * count, what);
    }
  }
});

test('one that was hit stands again after 75 steps', () => {
  for (const technique of [PUNCH, KICK, SPECIAL]) near(blow(0.6, technique).stood, 76, 1, `technique ${technique}`);
});

test('the fourth punch of a row throws it down, and it stays there', () => {
  const { arena, members: [eva, other], hits, sounds } = arenaWith(0.6, { n: EVA01, side: FRIEND }, facing(EVA00, 130));
  const stood = other.position[1];
  let top = 0;
  run(arena, 180, (step) => {
    if (step < 160) goOn(eva, PUNCH);
    top = Math.max(top, other.position[1]);
  });
  assert.deepEqual(hits.slice(0, 4).map(({ blow: kind }) => kind), [1, 1, 1, 3]);
  assert.ok(sounds.includes(1015) && sounds.includes(1020), 'other sounds for the heavy one');
  near(top - stood, 9.4, 0.5, 'height of the short flight');
});

test('a guarded blow costs a point, whatever it is worth, and only from the front', () => {
  for (const technique of [PUNCH, SPECIAL]) {
    const { arena, members: [eva, other], hits, sounds } = arenaWith(0.6, { n: EVA01, side: FRIEND }, facing(EVA00, 130));
    run(arena, 80, (step) => {
      other.guard();
      if (step === 5) eva.attack(technique);
    });
    assert.deepEqual([hits[0].result, hits[0].blow, hits[0].real], [RESULT.guarded, 0, 1]);
    assert.equal(hits[0].raw, technique === PUNCH ? 3 : 7);
    assert.equal(other.state, STATE.guard);
    assert.ok(sounds.includes(1025));
  }
});

test('the blows out of the air', () => {
  for (const [technique, sync, real, kind] of [[AIR_PUNCH, 0.6, 6, 1], [AIR_KICK, 0.6, 7, 3], [AIR_KICK, 1, 9, 3]]) {
    const { arena, members: [eva, other], hits } = arenaWith(sync, { n: EVA01, side: FRIEND }, facing(EVA00, 125));
    const stood = other.position[1];
    let top = 0;
    run(arena, 240, (step) => {
      if (step === 0) {
        eva.jump(HIGHER);
        eva.push = [0, eva.world.cmn(sync < eva.world.cmn(0x50) ? 0x14c : 0x150), 0];
      }
      if (step === 50) assert.ok(eva.attack(technique), 'it can strike up there');
      top = Math.max(top, other.position[1]);
    });
    assert.deepEqual([hits.length, hits[0].real, hits[0].blow], [1, real, kind], `technique ${technique} at ${sync}`);
    if (kind !== 3) continue;
    near(top - stood, 75.4, 1, 'height of the flight');
    near(other.position[2], -516, 12, 'where it lies');
    assert.equal(other.state, STATE.down);
  }
});

test('one blow hits everybody it meets once, and friends too', () => {
  const { arena, members: [eva, one, other], hits } = arenaWith(0.6, { n: EVA01, side: FRIEND }, { n: EVA00, side: ENEMY, at: [-63, -106], yaw: Math.PI }, { n: 102, side: ENEMY, at: [63, -106], yaw: 2 });
  run(arena, 60, (step) => step === 0 && eva.attack(KICK));
  assert.deepEqual(hits.map(({ victim }) => victim.n).sort(), [other.n, one.n]);

  const pair = arenaWith(0.6, { n: EVA01, side: FRIEND }, facing(EVA00, 130, FRIEND));
  const { members: [me, friend] } = pair;
  const rate = me.sync;
  run(pair.arena, 45, (step) => step === 0 && me.attack(PUNCH));
  assert.deepEqual([pair.hits.length, friend.hpMax - friend.hp], [1, 3]);
  near(me.sync, rate, 1e-6, 'but that is nothing to be proud of');
});

test('the last point makes it fall for good', () => {
  const { arena, members: [eva, other], hits, sounds } = arenaWith(0.6, { n: EVA01, side: FRIEND }, facing(EVA00, 130));
  other.hp = 2;
  run(arena, 250, (step) => step === 0 && eva.attack(PUNCH));
  assert.equal(hits[0].real, 3);
  assert.deepEqual([other.hp, other.state, other.slot], [0, STATE.dying, 45]);
  assert.ok(sounds.includes(1014), 'it can be heard falling');
});

test('the mark of a blow lies where the two shapes meet', () => {
  const { arena, members: [eva] } = arenaWith(0.6, { n: EVA01, side: FRIEND }, facing(EVA00, 130));
  let mark = null;
  run(arena, 60, (step) => {
    if (step === 0) eva.attack(PUNCH);
    mark ??= arena.characters.find(({ n }) => n === 432) ?? null;
  });
  assert.ok(mark, 'there is one');
  assert.ok(mark.position[1] > 60 && mark.position[2] < -40 && mark.position[2] > -130, `${mark.position}`);
  run(arena, 40);
  assert.ok(!arena.characters.includes(mark), 'and it goes');
  const ball = (x, radius) => ({ box: false, at: [x, 0, 0], radius });
  near(meetingPoint([ball(0, 10), ball(15, 10)])[0], 7.5, 5, 'between two balls');
});

// Things

test('what is before the hands decides about the way of grabbing', () => {
  const { arena, members: [eva, boss] } = arenaWith(0.6, { n: EVA01, side: FRIEND }, facing(BOSS, 170));
  assert.equal(whatToGrab(eva), WRESTLE);
  boss.setPosition([600, 0, 600]);
  run(arena, 2);
  assert.equal(whatToGrab(eva), LIFT, 'nothing at all');
  assert.ok(middleOfHands(eva).every(Number.isFinite));
});

test('a thing is lifted, thrown, and strikes whom it meets', () => {
  // [thing, points for the opponent, is the thing gone then]
  for (const [n, real, breaks] of [[314, 6, true], [315, 6, false], [310, 6, false]]) {
    const { arena, members: [eva, thing, other], hits, sounds } = arenaWith(0.6, { n: EVA01, side: FRIEND }, { n, at: [0, -110], yaw: 0.4 }, facing(201, 270));
    const before = other.hp;
    let caught = null;
    run(arena, 260, (step) => {
      if (step === 0) eva.grab(LIFT);
      if (eva.held) caught ??= step - 1;
      if (eva.held && step >= 20 && step < 75) eva.hold();
      if (step === 80) eva.throwHeld();
    });
    near(caught, 28, 2, `${n} is in the hands in step`);
    const { attacker, blow: kind, real: points } = hits.find(({ victim }) => victim === other);
    assert.deepEqual([attacker.n, kind, points, before - other.hp], [n, 2, real, real], `${n}`);
    assert.equal(thing.gone === true, breaks, `${n} breaks`);
    assert.ok(sounds.includes(1023) && sounds.includes(1012));
    assert.ok(!eva.held && !thing.holder, 'it is out of the hands');
  }
});

test('what she lifts is at her hands before the ground looks who is in the way', () => {
  for (const [n, pushed] of [[305, 1.5], [314, 16.31]]) { // how far back somebody 170 cm away pushes her with it
    const { arena, members: [eva] } = arenaWith(0.6, { n: EVA01, side: FRIEND }, { n, at: [0, -110], yaw: 0.4 }, facing(201, 170));
    run(arena, 81, (step) => {
      if (step === 10) eva.grab(LIFT);
      if (eva.held && step >= 30) eva.hold();
    });
    assert.equal(eva.held?.n, n);
    near(eva.position[2], pushed, 0.1, `${n} pushes her back`);
  }
});

test('a blow that turns her round does not swing what she holds to the other side', () => {
  const { arena, members: [eva, car, foe] } = arenaWith(0.6, { n: EVA01, side: FRIEND }, { n: 305, at: [0, -110], yaw: 0.4 }, { n: 106, side: ENEMY, at: [0, 140] });
  let [turn, at, seen] = [eva.turn, car.position, null];
  run(arena, 140, (step) => {
    if (eva.turn !== turn && Math.abs(eva.turn[1]) > 0.7) seen ??= Math.hypot(...car.position.map((part, i) => part - at[i]));
    [turn, at] = [eva.turn, [...car.position]];
    if (step === 0) eva.grab(LIFT);
    if (eva.held && step >= 20) eva.hold();
    if (step === 50) foe.attack(1);
  });
  assert.ok(seen !== null, 'it knocks her down');
  near(seen, 0, 5, 'way of the car in that step');
});

test('a thing can be put down again', () => {
  const { arena, members: [eva, car], hits } = arenaWith(0.6, { n: EVA01, side: FRIEND }, { n: 305, at: [0, -110], yaw: 0.4 });
  let top = 0;
  run(arena, 250, (step) => {
    if (step === 0) eva.grab(LIFT);
    if (eva.held && step >= 20 && step < 75) eva.hold();
    if (step === 80) eva.endHold();
    top = Math.max(top, car.position[1]);
  });
  near(top, 186, 3, 'how high it was held');
  near(car.position[1], 13, 1, 'it lies on its side');
  assert.deepEqual([Boolean(eva.held), eva.state, hits.filter(({ victim }) => victim !== car).length], [false, STATE.idle, 0]);
});

// Wrestling

test('only the big ones can be wrestled with', () => {
  const { arena, members: [eva, other] } = arenaWith(0.6, { n: EVA01, side: FRIEND }, facing(EVA00, 130));
  run(arena, 100, (step) => step === 0 && eva.grab(WRESTLE));
  assert.deepEqual([Boolean(eva.held), Boolean(other.holder), other.state], [false, false, STATE.idle]);
});

test('wrestling: both hold each other, and the blow with the head costs most', () => {
  const { arena, members: [eva, boss], hits, sounds } = arenaWith(0.6, { n: EVA01, side: FRIEND, words: ['otsufinal'] }, facing(BOSS, 170));
  const before = boss.hp;
  let caught = null;
  run(arena, 330, (step) => {
    if (step === 0) eva.grab(WRESTLE);
    if (eva.held && step < 90) eva.hold();
    if (eva.held) caught ??= step - 1;
    if (step === 60) assert.deepEqual([eva.state, boss.state], [STATE.hold, STATE.hold]);
    if (step === 91) assert.ok(eva.rideAttack(2, 0));
  });
  near(caught, 42, 2, 'caught in step');
  assert.deepEqual(hits.filter(({ result }) => result === RESULT.hit).map(({ real }) => real), [12]);
  assert.deepEqual([before - boss.hp, Boolean(eva.held), Boolean(boss.holder)], [12, false, false]);
  assert.ok(sounds.includes(1023) && sounds.includes(1014));
});

// Effects

test('an effect with shapes strikes for its owner, again after 15 frames', () => {
  const { arena, members: [eva, boss], hits } = arenaWith(0.6, { n: EVA01, side: FRIEND, words: ['otsufinal'] }, facing(BOSS, 420));
  const BEAM = 439;
  const steps = [];
  run(arena, 200, (step) => {
    if (step === 0) boss.attack(SPECIAL);
    while (steps.length < hits.length) steps.push(step - 1);
  });
  assert.deepEqual(hits.map(({ attacker, victim, real, blow: kind }) => [attacker.n, victim.n, real, kind]), Array(3).fill([BEAM, EVA01, 8, 3]));
  near(steps[0], 118, 1, 'the first');
  assert.deepEqual([steps[1] - steps[0], steps[2] - steps[1]], [15, 15]);
});

test('an effect that its clip carries along strikes where it was a step before', () => {
  const [KATSURAGI, ORB] = [218, 440]; // measured with these in fight 16
  const { arena, members: [him, other] } = arenaWith(0.6, { n: KATSURAGI, side: ENEMY }, facing(EVA01, 423, FRIEND));
  let orb = null;
  const ways = new Set();
  let before = null;
  const hit = [];
  run(arena, 90, (step) => {
    if (step === 0) him.attack(2);
    if (other.hp < other.hpMax) hit.push(step - 1);
    orb = arena.characters.find(({ n }) => n === ORB) ?? null;
    if (orb && before) ways.add([0, 2].map((axis) => Math.round(orb.shapes.list[0].at[axis] - before[axis])).join());
    before = orb && [...orb.position];
  });
  assert.equal(ways.size, 1, `always as far from there: ${[...ways].join(' ')}`);
  assert.equal(hit[0], 80, 'as in the original');
  assert.ok(Math.hypot(orb.position[0], orb.position[2]) > 300, 'it has come a long way');
});

// Shapes

test('all shapes of one are tried before those that it carries', () => {
  const solids = (x) => {
    const made = new Solids({ nodes: [{ bone: 0, mask: HIT.wall, shapes: [{ box: false, center: [x, 0, 0], half: [0, 0, 0], radius: 10 }] }] }, HIT.wall);
    made.place(() => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    return made;
  };
  const hands = new Solids({ nodes: [0, 50].map((x) => ({ bone: 0, mask: HIT.wall, shapes: [{ box: false, center: [x, 0, 0], half: [0, 0, 0], radius: 10 }] })) }, HIT.wall);
  hands.place(() => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const [body, carried] = [solids(55), solids(5)];
  const frames = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  body.join(carried, frames);
  assert.ok(hands.touch(body)[1] === body.list[0], 'the second hand on the body comes before the first on the thing');
  body.move(-100, 0);
  assert.deepEqual([body, carried].map(({ list }) => list[0].at[0]), [-45, -95], 'it goes along');
  body.move(100, 0);
  body.part(carried);
  assert.ok(hands.touch(body)[1] === body.list[0]);
  body.move(100, 0);
  assert.deepEqual([hands.touch(body), carried.list[0].at[0]], [null, 5], 'it is left behind and no longer felt');
});

test('within a pair of nodes the own first shape counts, between nodes the first of the others', () => {
  const ball = (x) => ({ box: false, center: [x, 0, 0], half: [0, 0, 0], radius: 10 });
  const solids = (...nodes) => new Solids({ nodes: nodes.map((places) => ({ bone: -1, mask: HIT.wall, shapes: places.map(ball) })) }, HIT.wall);
  const places = (touch) => touch.map(({ at }) => at[0]);
  const own = solids([100, 0]); // each of them touches another one, as the two balls of the bodies do
  assert.deepEqual(places(own.touch(solids([5, 105]))), [100, 105], 'from 0x295c40 on');
  assert.deepEqual(places(own.touch(solids([5], [105]))), [0, 5], 'from 0x295d38 on');
});

// The feelers of fight 1

const SHINJI = 1;
const GIRL = 213;
const REI = 2;
const PULL = 3;
const FRAMES_OUT = 1200;

/** The girl looks along -z at Rei, 220 cm away, with both arms in her. Shinji is at `at`, `yaw` as given. */
function feelers(at, yaw) {
  const fight = arenaWith(0, { n: SHINJI, side: FRIEND, at, yaw }, { n: GIRL, side: ENEMY, at: [0, 0] }, { n: REI, side: FRIEND, at: [0, -220], yaw: Math.PI });
  const [shinji, girl, rei] = fight.members;
  girl.attach(rei);
  run(fight.arena, 200);
  shinji.setPosition([at[0], shinji.position[1], at[1]]);
  rei.setPosition([0, rei.position[1], -220]);
  run(fight.arena, 1);
  for (const arm of girl.arms) [arm.hp, arm.hpFraction] = [100, 0];
  return { ...fight, shinji, girl, rei };
}

const beside = (along, left) => [[-left, -along], left > 0 ? -Math.PI / 2 : Math.PI / 2];

test('the feelers stick in Rei and cost her a point every hundred frames', () => {
  const { arena, girl, rei } = feelers([500, 500], 0);
  assert.equal(girl.stuckBits, 0b110);
  assert.ok(girl.arms.every((arm) => arm.isStuck && arm.visible));
  const before = rei.hp;
  run(arena, 200);
  near(before - rei.hp, 2, 1, 'points');
});

test('a feeler is pulled out in about six seconds, and the other stays', () => {
  const { arena, shinji, girl, sounds } = feelers(...beside(150, 62));
  let [caught, empty, out] = [null, null, null];
  const held = [];
  run(arena, 480, (step) => {
    if (step === 0) assert.ok(shinji.grab(PULL));
    if (shinji.held && step >= 15) shinji.hold();
    if (shinji.held) caught ??= step - 1;
    held.push(shinji.held);
    if (!girl.arms[0].hp) empty ??= step - 1;
    if (!girl.arms[0].isStuck) out ??= step - 1;
  });
  near(caught, 33, 2, 'caught in step');
  near(empty - caught, 285, 3, 'without points after');
  near(out - empty, 60, 2, 'and out after');
  assert.deepEqual([girl.stuckBits, girl.pulledArms, girl.arms[1].isStuck], [0b100, 1, true]);
  assert.ok(sounds.includes(1022));
  run(arena, 100);
  assert.equal(girl.arms[0].visible, false, 'it has gone back into her');
  assert.equal(girl.arms[1].hp, 100);
  const count = () => girl.arms.map(({ links }) => links.list.filter(({ there }) => there).length);
  assert.deepEqual(count(), [0, 9], 'a hidden one can\'t be hit, and strikes nobody');
  const everywhere = new Solids({ nodes: [{ bone: 0, mask: HIT.wall, shapes: [{ box: false, center: [0, 100, 0], half: [0, 0, 0], radius: 500 }] }] }, HIT.wall);
  everywhere.place(() => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  assert.equal(everywhere.touch(girl.arms[0].links), null);
  assert.ok(everywhere.touch(girl.arms[1].links));
  assert.equal(girl.pulledArms, 1);
});

test('a feeler that begins where it ends can be held, too', () => {
  const { arena, shinji, girl, rei } = feelers(...beside(150, 62));
  const [arm] = girl.arms;
  shinji.grab(PULL);
  run(arena, 5);
  rei.nodePosition = () => [...arm.position];
  const record = shinji.attackRecord();
  shinji.attackRecord = () => ({ ...record, sound: 0 }); // it has no place without a touch
  assert.equal(arm.getCaught(shinji), true);
  assert.equal(arm.holder, shinji);
  arm.release();
  assert.equal(arm.holder, null);
});

test('what was pulled out grows again, with fewer points', () => {
  const { arena, shinji, girl } = feelers(...beside(150, 62));
  girl.arms[0].hp = 2;
  run(arena, 150, (step) => {
    if (step === 0) shinji.grab(PULL);
    if (shinji.held && step >= 15) shinji.hold();
  });
  shinji.setPosition([600, shinji.position[1], 600]);
  assert.equal(girl.stuckBits, 0b100);
  run(arena, FRAMES_OUT);
  assert.equal(girl.stuckBits, 0b100, 'not yet');
  run(arena, 700);
  assert.deepEqual([girl.stuckBits, girl.arms[0].hp, girl.arms[0].hpMax], [0b110, 75, 75]);
  assert.ok(girl.arms[0].links.list.every(({ there }) => there), 'and can be hit again');
});

test('a blow takes 25 points from a feeler, but never the last one', () => {
  const { arena, shinji, girl } = feelers(...beside(110, 70));
  const seen = [];
  run(arena, 160, (step) => {
    if (step === 0) shinji.attack(PUNCH);
    if (step === 80) for (const arm of girl.arms) arm.hp = 10;
    if (step === 85) shinji.attack(PUNCH);
    if (seen.at(-1) !== girl.arms[0].hp) seen.push(girl.arms[0].hp);
  });
  assert.deepEqual(seen, [100, 75, 10, 1]);
  assert.equal(girl.stuckBits, 0b110);
  assert.equal(girl.hp, girl.hpMax, 'nothing hurts her');
});

test('the four strikes of the feelers', () => {
  const polar = (degrees) => [-130 * Math.sin((degrees * Math.PI) / 180), -130 * Math.cos((degrees * Math.PI) / 180)];
  // [technique, side, points, step, blow]
  for (const [technique, degrees, real, step, kind] of [[0, 45, 2, 69, 1], [1, -75, 2, 84, 1], [2, 15, 3, 75, 3], [3, -15, 3, 77, 3]]) {
    const { arena, shinji, girl, hits } = feelers(polar(degrees), Math.PI);
    const before = shinji.hp;
    let struck = null;
    run(arena, 170, (now) => {
      if (now === 0) assert.ok(girl.attack(technique));
      if (now === 20) assert.equal(girl.stuckBits, technique % 2 ? 0b010 : 0b100, 'the arm is out of Rei meanwhile');
      if (hits.length) struck ??= now - 1;
    });
    assert.deepEqual([hits.length, hits[0].real, hits[0].blow, before - shinji.hp], [1, real, kind, real], `technique ${technique}`);
    near(struck, step, 5, `technique ${technique} lands in step`);
    assert.equal(girl.stuckBits, 0b110, 'and it sticks again');
  }
});

test('no strike with an arm that is held', () => {
  const { arena, shinji, girl } = feelers(...beside(150, 62));
  run(arena, 60, (step) => {
    if (step === 0) shinji.grab(PULL);
    if (shinji.held && step >= 15) shinji.hold();
  });
  assert.ok(girl.arms[0].holder === shinji);
  assert.equal(girl.attack(0), false);
  assert.equal(girl.attack(1), true);
});

test('once Rei is dead the feelers go back, one after the other', () => {
  const { arena, girl, rei } = feelers([500, 500], 0);
  rei.hp = 1;
  const left = [null, null];
  let dead = null;
  run(arena, 260, (step) => {
    if (rei.death) dead ??= step;
    girl.arms.forEach((arm, i) => { if (!arm.isStuck) left[i] ??= step; });
  });
  near(left[0] - dead, 30, 2, 'the first');
  near(left[1] - dead, 60, 2, 'the second');
  assert.equal(girl.stuckBits, 0);
});
