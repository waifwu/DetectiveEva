import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { fall, groundHeight, HIT, readHits, settle, Solids } from '../formats/hits.mjs';
import { particleLook, readParticles, sharedRandom, startParticles, stepParticles } from '../formats/particles.mjs';
import { GAME } from './files.mjs';

const DATA = join(GAME, 'data', 'DATA01', 'd');
const filesOf = (folder, ending) => readdirSync(join(DATA, folder), { recursive: true })
  .filter((name) => name.endsWith(ending))
  .sort()
  .map((name) => join(DATA, folder, name));

const particleFiles = filesOf('ptd', '.ptd');
const hitFiles = [...filesOf('chr', '.hat'), ...filesOf('map', '.hat')];
const kinds = particleFiles.map((file) => readParticles(readFileSync(file)));

test('every particle file reads', () => {
  assert.equal(kinds.length, 52);
  for (const kind of kinds) {
    assert.ok(kind.max > 0 && kind.life.value > 0);
    assert.ok(kind.blend.every((name) => name !== null));
    assert.ok(kind.uv.every((part) => part >= 0 && part <= 1));
    const picture = join(DATA, 'tex', `particle${kind.texture}.png`);
    const packed = join(GAME, 'data', 'packs', 'effect', 'd', 'tex', `particle${kind.texture}.png`);
    assert.ok(existsSync(picture) || existsSync(packed), `no picture ${kind.texture}`);
  }
});

test('the shared random numbers are those of the game', () => {
  const random = sharedRandom(0);
  assert.deepEqual([random(), random(), random()], [1013904223, 1196435762, 3519870697]);
});

function run(kind, state, random, frames, emitting = true) {
  for (let i = 0; i < frames; i++) stepParticles(kind, state, { emitting, random });
  return state;
}

test('the same numbers give the same movement, also from a saved state', () => {
  for (const kind of kinds) {
    const random = sharedRandom(1);
    const state = run(kind, startParticles(random), random, 90);
    const again = sharedRandom(1);
    const half = structuredClone(run(kind, startParticles(again), again, 40));
    assert.deepEqual(run(kind, half, again, 50), state);
  }
});

test('particles stay within their number and end when the effect is off', () => {
  kinds.forEach((kind, i) => {
    const random = sharedRandom(i);
    const state = startParticles(random);
    let most = 0;
    for (let frame = 0; frame < 240; frame++) {
      stepParticles(kind, state, { random });
      most = Math.max(most, state.particles.length);
      for (const particle of state.particles) {
        const { size, color, angle } = particleLook(kind, particle);
        assert.ok([...particle.position, ...size, angle].every(Number.isFinite));
        assert.ok(color.every((part) => part >= 0 && part <= 255));
      }
    }
    assert.ok(most > 0 && most <= kind.max, `${particleFiles[i]}: ${most} of ${kind.max}`);
    const longest = kind.life.value + Math.abs(kind.life.spread);
    run(kind, state, random, Math.ceil(longest * 60) + 2, false);
    assert.equal(state.particles.length, 0);
  });
});

test('a particle moves by its speed and its force', () => {
  const plain = { value: 0, spread: 0 };
  const kind = {
    ...kinds[0],
    max: 1,
    emitterSize: [0, 0, 0],
    count: { value: 1, spread: 0 },
    gap: plain,
    life: { value: 1, spread: 0 },
    speed: { value: 60, spread: 0 },
    direction: { value: [0, 0, 1], spread: [0, 0, 0] },
    force: [0, -60, 0],
    startColor: [0, 0, 0, 200],
    endColor: [0, 0, 0, 0],
    startSize: [plain, plain],
    endSize: [{ value: 60, spread: 0 }, plain],
    endSizeJitter: 0,
    turning: false,
    attached: false,
  };
  // The emitter looks along x and stands at 100, 0, 0.
  const matrix = [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 100, 0, 0, 1];
  const random = sharedRandom(5);
  const state = startParticles(random);
  for (let i = 0; i < 31; i++) stepParticles(kind, state, { matrix, random });
  const [particle] = state.particles;
  const near = (value, wanted) => assert.ok(Math.abs(value - wanted) < 0.01, `${value} is not ${wanted}`);
  near(particle.position[0], 130); // 30 steps after it was made
  near(particle.position[1], -(30 * 31) / 2 / 60);
  near(particle.position[2], 0);
  const look = particleLook(kind, particle);
  near(look.size[0], 30);
  assert.ok(Math.abs(look.color[3] - 100) <= 1);
});

test('particles turn, change and come as the game does it', () => {
  const plain = { value: 0, spread: 0 };
  const kind = {
    ...kinds[0],
    max: 100,
    emitterSize: [0, 0, 0],
    count: { value: 1, spread: 0 },
    gap: { value: 5.5 / 60, spread: 0 },
    life: { value: 10, spread: 0 },
    speed: plain,
    startSize: [plain, plain],
    endSize: [{ value: 10, spread: 0 }, plain],
    endSizeJitter: 0.25,
    turning: true,
    attached: false,
    angle: plain,
    spin: { value: 0.02, spread: 0.01 },
  };
  // Without the shared numbers' chance: 0 and nearly 1 (0x2a2390).
  for (const [number, jitter, spin] of [[0, 0.75, 0.01], [2 ** 32 - 1, 1.25, 0.015]]) {
    const state = startParticles(() => 0);
    stepParticles(kind, state, { random: () => number });
    assert.ok(Math.abs(state.particles[0].endSize[0] - (10 + jitter)) < 1e-6);
    assert.ok(Math.abs(state.particles[0].spin - spin) < 1e-6);
  }
  // Switched off, it still keeps the time of the next one, and doesn't make up for those it left out.
  const state = startParticles(() => 0);
  const made = (frames, emitting) => run(kind, state, () => 0, frames, emitting).particles.length;
  assert.deepEqual([made(1, true), made(5, true), made(1, true)], [1, 1, 2]); // at 1 and at 7
  assert.deepEqual([made(8, false), made(3, true), made(1, true)], [2, 2, 3]); // not at 13, then at 19
});

test('damaged particle files are refused', () => {
  const data = readFileSync(particleFiles[0]);
  assert.throws(() => readParticles(data.subarray(0, 100)));
  assert.throws(() => readParticles(new Uint8Array(0xd0)));
});

test('every hit file reads', () => {
  assert.equal(hitFiles.length, 86);
  for (const file of hitFiles) {
    const { nodes, roots } = readHits(readFileSync(file));
    assert.ok(roots.length > 0, file);
    const reached = new Set();
    const visit = (node) => {
      assert.ok(!reached.has(node), `${file}: a node is used twice`);
      reached.add(node);
      node.children.forEach(visit);
    };
    roots.forEach(visit);
    assert.equal(reached.size, nodes.length, file);
  }
});

test('damaged hit files are refused', () => {
  const data = Uint8Array.from(readFileSync(hitFiles[0]));
  assert.throws(() => readHits(data.subarray(0, data.length / 2)));
  assert.throws(() => readHits(data.subarray(4)));
  for (let i = 0; i < data.length; i += 7) {
    const broken = Uint8Array.from(data);
    broken[i] ^= 0xff;
    try {
      readHits(broken);
    } catch (error) {
      assert.match(error.message, /damaged|not a hit file/);
    }
  }
});

const still = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const mapHits = (name) => readHits(readFileSync(join(DATA, 'map', name, `${name}.hat`)));

test('the ground is the top of the ground shapes, and the floor elsewhere', () => {
  let found = 0;
  for (const file of filesOf('map', '.hat')) {
    const hits = readHits(readFileSync(file));
    assert.equal(groundHeight(hits, 1e6, 0, 1e6), 0);
    for (const node of hits.nodes) {
      if ((node.mask & HIT.ground) === 0) continue;
      for (const shape of node.shapes) {
        const [x, y, z] = shape.center;
        const top = y + (shape.box ? shape.half[1] : shape.radius);
        const ground = groundHeight(hits, x, top, z, { floor: -1e6, frames: () => still });
        assert.ok(ground >= top - 0.01 && ground <= top + 50, `${file}: ${ground} is not ${top}`);
        found += 1;
      }
    }
  }
  assert.ok(found > 0);
  assert.equal(groundHeight(null, 0, 10, 0), 0);
});

test('the search for the ground starts 50 units above the feet', () => { // 0x2f9b10
  const box = (low, high, more) => ({ box: true, center: [0, (low + high) / 2, 0], half: [10, (high - low) / 2, 10], radius: 0, skipped: false, ...more });
  const under = (shapes, options) => {
    const node = { bone: -1, mask: HIT.ground, treeMask: HIT.ground, children: [], shapes };
    return groundHeight({ nodes: [node], roots: [node] }, 0, 0, 0, options);
  };
  assert.equal(under([box(0, 40)]), 40);
  assert.equal(under([box(0, 40), box(55, 60)]), 40); // too high up
  assert.equal(under([box(0, 60)]), 50); // it starts inside
  assert.equal(under([box(0, 40, { skipped: true })]), 0);
  assert.equal(under([box(-60, -30)]), 0);
  assert.equal(under([box(-60, -30)], { floor: -1e6 }), -30);
  assert.equal(under([{ box: false, center: [0, 30, 0], half: [0, 0, 0], radius: 5 }]), 35);
  assert.equal(under([{ box: false, center: [0, 45, 0], half: [0, 0, 0], radius: 10 }]), 50);
});

test('the scripts put characters on the ground that is found', () => {
  const near = (value, wanted) => assert.ok(Math.abs(value - wanted) < 1.1, `${value} is not ${wanted}`);
  // Lines 113, 29 and 34 of btl/101, 303 and 509.
  near(groundHeight(mapHits('001'), 1242, 21, 852), 21);
  near(groundHeight(mapHits('004'), 1672.2, 72.1, -338.8), 72.1);
  near(groundHeight(mapHits('010'), 500, 42, 800), 42);
});

test('ground on a frame moves with it', () => {
  const hits = mapHits('001');
  const moved = [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 5e4, 300, 0, 1]; // a quarter turn
  const frames = (id) => (id === 505 ? moved : null);
  const at = (x, z, options) => groundHeight(hits, x, 320, z, options);
  assert.equal(at(5e4, 0), 0);
  assert.ok(Math.abs(at(5e4, 0, { frames }) - 320) < 1);
  assert.ok(at(5e4 + 260, 340, { frames }) > 300); // the box is 351 long and 267 deep
  assert.equal(at(5e4 + 340, 0, { frames }), 0);
});

test('balls and boxes touch', () => {
  const HALF = Math.SQRT1_2;
  const solids = (shape, matrix) => {
    const one = new Solids({ nodes: [{ bone: 7, mask: HIT.wall, shapes: [{ center: [0, 0, 0], half: [0, 0, 0], radius: 0, box: false, ...shape }] }] }, HIT.wall);
    assert.equal(one.touch(one), null); // not in place yet
    one.place((id) => (id === 7 ? matrix : null));
    return one;
  };
  const at = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
  const turned = (x, y, z) => [HALF, 0, -HALF, 0, 0, 1, 0, 0, HALF, 0, HALF, 0, x, y, z, 1]; // by 45 degrees
  const ball = { radius: 10 };
  const box = { box: true, half: [10, 20, 10] };
  const touch = (a, b) => solids(...a).touch(solids(...b)) !== null;
  assert.ok(touch([ball, at(0, 0, 0)], [ball, at(19, 0, 0)]) && !touch([ball, at(0, 0, 0)], [ball, at(12, 12, 12)]));
  for (const swap of [false, true]) {
    const both = (a, b) => (swap ? touch(b, a) : touch(a, b));
    assert.ok(both([ball, at(19, 0, 0)], [box, at(0, 0, 0)]));
    assert.ok(!both([ball, at(19, 0, 19)], [box, at(0, 0, 0)]) && both([ball, at(16, 0, 16)], [box, at(0, 0, 0)]));
    assert.ok(both([ball, at(23, 0, 0)], [box, turned(0, 0, 0)]) && !both([ball, at(17, 0, 17)], [box, turned(0, 0, 0)]));
    assert.ok(both([box, at(23, 39, 0)], [box, turned(0, 0, 0)]) && !both([box, at(25, 0, 0)], [box, turned(0, 0, 0)]));
    assert.ok(!both([box, at(0, 41, 0)], [box, turned(0, 0, 0)]) && !both([box, at(18, 0, 18)], [box, turned(0, 0, 0)]));
  }
  // The matrix of a long wall that is a little too short: a ball meets it later than a true box (0x296600). At place 2.
  const wall = { box: true, half: [1000, 100, 50] };
  const shorter = (size) => at(0, 0, 0).map((part, i) => (i < 12 ? part * size : part));
  assert.deepEqual([1059.85, 1059.95].map((x) => touch([{ radius: 60 }, at(x, 0, 0)], [wall, shorter(0.9999)])), [true, false]);
  assert.deepEqual([1059.95, 1060.05].map((x) => touch([{ radius: 60 }, at(x, 0, 0)], [wall, shorter(1)])), [true, false]);
  // Two long rods, each on an edge, one across the other: only straight up they are apart.
  const along = (y) => [1, 0, 0, 0, 0, HALF, HALF, 0, 0, -HALF, HALF, 0, 0, y, 0, 1];
  const across = [HALF, HALF, 0, 0, -HALF, HALF, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const rods = (y) => touch([{ box: true, half: [100, 10, 10] }, along(y)], [{ box: true, half: [10, 10, 100] }, across]);
  assert.deepEqual([rods(28), rods(29)], [true, false]); // 20 times the root of 2
  // The original adds 0.001 to each cosine (0x296040): long ones side by side meet a little before they touch.
  const beam = { box: true, half: [10, 10, 1000] };
  assert.deepEqual([21, 21.1].map((x) => touch([beam, at(0, 0, 0)], [beam, at(x, 0, 0)])), [true, false]);
  const moving = solids(ball, at(0, 0, 0));
  moving.move(100, 50);
  assert.deepEqual(moving.list[0].at, [100, 0, 50]);
});

test('a character stands 2 units above the ground, or falls', () => {
  const body = { y: 2.5, speed: 0, falling: false };
  assert.equal(settle(body, 0), 0);
  assert.equal(body.y, 2);
  body.y = 102;
  let frames = 0;
  let landing = 0;
  settle(body, 0);
  while (body.falling && frames < 1000) {
    fall(body);
    landing = settle(body, 0);
    frames += 1;
  }
  assert.equal(body.y, 2);
  assert.equal(frames, 27); // one metre takes 0.45 seconds
  assert.ok(landing > 4.2 && landing < 4.5);
});
