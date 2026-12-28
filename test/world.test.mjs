// The 3D scene without a screen: camera, falling, links, clips, filters, and every character of every cutscene.
import assert from 'node:assert/strict';
import test from 'node:test';

import { Assets, filesOfCutscene } from '../engine/assets.mjs';
import { typeOf } from '../engine/figure.mjs';
import { degreesOf } from '../engine/matrix.mjs';
import { World } from '../engine/world.mjs';
import { createAssets, readData } from './assets.mjs';
import { listScripts, readScript } from './files.mjs';

const assets = createAssets();
const createWorld = (options = {}) => new World({ assets, random: () => 0.5, ...options });

const near = (value, wanted, error = 0.01) => assert.ok(Math.abs(value - wanted) <= error, `${value} is not ${wanted}`);
const nearAll = (values, wanted, error) => wanted.forEach((one, i) => near(values[i], one, error));
const run = (world, steps) => {
  for (let i = 0; i < steps; i += 1) world.update(1);
};

/** A world with a character in it. */
function createScene(place, character, position, options) {
  const world = createWorld(options);
  world.makePlace(place);
  world.make(character);
  if (position) world.current.move({ x: position[0], y: position[1], z: position[2] });
  return world;
}

const scripts = listScripts('btl').filter((name) => /^btl\/[1-5]\d\d\/start$/.test(name)).map((name) => [name.slice(4, 7), readScript(name)]);

// The camera

test('a camera move starts and ends softly and takes one more step', () => {
  const world = createWorld();
  world.makePlace(0);
  world.cameraTo({ eye: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 100 }, frames: 0 });
  run(world, 1);
  assert.equal(world.cameraBusy, false);
  world.cameraTo({ eye: { x: 100, y: 0, z: 0 }, target: { x: 0, y: 0, z: 100 }, frames: 60 });
  const at = [0];
  while (world.cameraBusy) {
    run(world, 1);
    at.push(world.camera.eye[0]);
    near(world.camera.target[0], at.at(-1) - at.at(-2), 1e-9); // still looks the way of the step before (0x29ab10)
  }
  for (const [step, wanted] of [[1, 0.0824], [15, 15.625], [30, 50], [45, 84.375], [60, 100]]) near(at[step], wanted, 0.001);
  assert.equal(at.length - 1, 61);

  world.cameraTo({ eye: { x: 0, y: 0, z: 0 }, frames: 10 });
  let steps = 0;
  for (; world.cameraBusy; steps += 1) world.update(0.5); // in slow motion
  assert.equal(steps, 21);
});

test('the camera goes after a character, the nearer to it the less', () => {
  for (const [final, start, farthest] of [[false, 500, 600], [true, 525, 650]]) {
    const world = createScene(0, { n: 1, set: 1 }, [0, 2, 0]);
    const { current, camera } = world;
    world.follow({ n: 1, frames: 0, final });
    run(world, 1);
    const height = 2 + current.height * 0.7;
    nearAll(camera.eye, [0, height + 200, start], 1e-4);
    current.move({ x: 0, y: 2, z: -300 });
    run(world, 2); // a step more for the target, as in every move
    const [eye, target] = [start * 0.9 + (farthest - 300) * 0.1, -30];
    nearAll(camera.eye, [0, height + 200, eye * 0.9 + (farthest - 300) * 0.1], 1e-3);
    near(camera.target[2] - camera.eye[2], target - eye, 1e-3);
  }
});

test('a camera curve goes through its keys', () => {
  const eye = [[0, -1077], [500, -1708.413086], [1000, -1507.453857]].map(([time, x]) => ({ time, x, y: 0, z: 0 })); // 103
  const world = createWorld();
  world.makePlace(0);
  world.cameraAlong({ eye });
  run(world, 60);
  for (const wanted of [-1496.753, -1708.413, -1711.98]) { // at 250, 500 and 750
    run(world, 250);
    near(world.camera.eye[0], wanted, 0.01);
  }
  assert.ok(world.cameraBusy);
  run(world, 251);
  assert.equal(world.cameraBusy, false);
});

test('the camera shakes like a spring, several pushes at once, or not at all', () => {
  const shaking = (steady, pushes = 1) => {
    const world = createWorld();
    world.makePlace(0);
    world.steady = steady;
    world.cameraTo({ eye: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 1 }, frames: 0 });
    for (let i = 0; i < pushes; i += 1) world.shake({});
    const ways = [];
    for (let i = 0; i < 130; i += 1) {
      run(world, 1);
      ways.push(world.camera.eye[1]);
    }
    return ways;
  };
  const once = shaking(false);
  nearAll(once, [22.5, 40.5, 52.65, 58.32, 57.591], 0.001);
  assert.ok(once.slice(123).every((way) => Math.abs(way) < 1e-9) && once.slice(100, 122).some((way) => Math.abs(way) > 1e-3));
  nearAll(shaking(false, 2), [45, 81, 105.3], 0.001);
  assert.ok(shaking(true).every((way) => way === 0));
});

test('shaking pushes the camera itself, so a cut or a move in the middle of it shows only what is new', () => {
  const swing = [22.5, 40.5, 52.65, 58.32, 57.591];
  const start = (frames, steps = 2) => {
    const world = createWorld();
    world.makePlace(0);
    const height = (y, more) => world.cameraTo({ eye: { x: 0, y, z: 0 }, target: { x: 0, y, z: 1 }, ...more });
    height(0, { frames: 0 });
    world.shake({});
    run(world, steps);
    height(1000, { frames });
    return world;
  };
  const cut = start(0);
  for (const way of swing.slice(2)) {
    run(cut, 1);
    near(cut.camera.eye[1], 1000 + way - swing[1], 0.001);
    near(cut.camera.target[1], 1000 + way - swing[1], 0.001);
  }
  run(cut, 130);
  near(cut.camera.eye[1], 1000 - swing[1], 0.001); // and there it stays
  // The end of the shaking takes back what is left of it, also from a new place.
  const stopped = start(0);
  stopped.stopShaking();
  run(stopped, 3);
  near(stopped.camera.eye[1], 1000 - swing[1], 0.001);
  const move = start(60, 1);
  run(move, 1);
  near(move.camera.eye[1], 22.5 + (1000 - 22.5) * 0.000824 + swing[1] - swing[0], 0.01);
});

test('the camera keeps its way to the character it is tied to', () => {
  const world = createScene(1, { n: 1, set: 10 }, [1242, 21, 852]); // 101
  run(world, 5);
  world.cameraTo({ eye: { x: 1000, y: 100, z: 800 }, target: { x: 1200, y: 100, z: 800 }, frames: 0 });
  run(world, 2);
  world.linkCamera({ character: true, tag: 0 });
  world.current.move({ x: 1252, z: 832 });
  run(world, 1);
  nearAll(world.camera.eye, [1010, 100, 780], 0.5);
  world.linkCamera(null);
  world.current.move({ x: 0 });
  run(world, 1);
  nearAll(world.camera.eye, [1010, 100, 780], 0.5);
});

// Ground

test('characters stand on the ground of their place, or fall to it', () => {
  for (const [place, spot, height] of [[1, [1242, 60, 852], 22], [4, [1672.2, 120, -338.8], 74], [10, [500, 90, 800], 44.3]]) {
    const world = createScene(place, { n: 3, set: 10 }, spot);
    run(world, 60);
    near(world.current.position[1], height, 0.1);
  }
  const world = createScene(2, { n: 3, set: 10 }, [0, 10000, 0]);
  run(world, 1);
  near(world.current.position[1], 10000, 0.001); // sees that there is nothing below
  run(world, 1);
  near(10000 - world.current.position[1], 0.272, 0.001);
  run(world, 59);
  near(10000 - world.current.position[1], 498.5, 0.1);
});

test('without height, or as a simple figure or an effect, a character stays where it is put', () => {
  const world = createWorld();
  world.makePlace(1);
  for (const options of [{ n: 101, set: 10 }, { n: 1, set: 10, simple: true }, { n: 425, set: 1 }, { n: 4 }, { n: 208 }]) {
    world.make(options);
    world.current.move({ x: 615, y: 500, z: 428 });
    if (options.n === 101) world.current.collide('height', false);
    run(world, 30);
    assert.equal(world.current.position[1], 500);
  }
});

test('a hard landing raises dust, but not at once after the character was made', () => {
  const dustAfter = (steps) => {
    const world = createScene(1, { n: 1, set: 10 }, [1242, 22, 852]);
    run(world, steps);
    world.current.move({ y: 122 }); // a metre, which takes 27 frames
    run(world, 29);
    near(world.current.position[1], 22, 0.1);
    return world.characters.filter(({ n }) => n === 436).map(({ position }) => position[1]);
  };
  assert.deepEqual(dustAfter(1), []);
  assert.equal(dustAfter(40).length, 1);
  near(dustAfter(40)[0], 22, 0.1);
});

test('shadows know how high the feet are above the ground', () => {
  const world = createScene(1, { n: 1, set: 10 }, [1242, 22, 852]);
  run(world, 5);
  assert.equal(world.current.feet.length, 2);
  for (const { height } of world.current.feet) near(height, 0, 1);
  world.current.shadow(false);
  run(world, 1);
  assert.equal(world.current.feet, null);
});

test('some characters can be stood on', () => {
  const world = createScene(1, { n: 208 }, [1242, 22, 852]);
  world.current.collide('move', false);
  world.make({ n: 3, set: 10 });
  world.current.collide('move', false);
  world.current.move({ x: 1242, y: 2000, z: 852 });
  run(world, 200);
  assert.ok(world.current.position[1] > 40, `${world.current.position[1]}`);
});

test('one that walks into another goes round it, the slower the more it turns', () => {
  const world = createScene(0, { n: 1, set: 1, id: 2 }, [0, 2, -300]);
  world.make({ n: 1, set: 1, id: 3 });
  const { current } = world;
  current.move({ x: 10, y: 2, z: 0 }); // looks at the other
  current.play({ n: 10, loop: true });
  run(world, 3);
  const free = createScene(0, { n: 1, set: 1 }, [10, 2, 0]);
  free.current.play({ n: 10, loop: true });
  run(free, 3);
  let slowest = 1;
  for (let i = 0; i < 400; i += 1) {
    const [before, freely] = [current, free.current].map(({ position }) => position);
    run(world, 1);
    run(free, 1);
    const [way, straight] = [[current, before], [free.current, freely]].map(([{ position }, old]) => [position[0] - old[0], position[2] - old[2]]);
    const speed = Math.hypot(...way) / Math.hypot(...straight);
    const cos = (way[0] * straight[0] + way[1] * straight[1]) / Math.hypot(...way) / Math.hypot(...straight);
    near(speed, 1 - Math.acos(Math.min(cos, 1)) / (Math.PI / 2), 0.02);
    slowest = Math.min(slowest, speed);
  }
  assert.ok(slowest < 0.8, `${slowest}`);
  assert.ok(current.position[2] < -400 && Math.abs(current.position[0]) > 50);
});

test('characters that stand in each other make room', () => {
  const world = createScene(2, { n: 104, set: 51 }, [-1080.2, 2, -3457.2]); // 201
  const one = world.current;
  world.make({ n: 101, set: 51 });
  const other = world.current;
  const apart = () => Math.hypot(one.position[0] - other.position[0], one.position[2] - other.position[2]);
  other.move({ x: -1086.7, y: 2, z: -3547.5 });
  assert.ok(apart() < 91);
  run(world, 20);
  near(apart(), 120, 1.5); // two times 60, the size of their shapes
  other.collide('move', false);
  other.move({ x: -1086.7, y: 2, z: -3547.5 });
  const { position } = one;
  run(world, 20);
  nearAll(one.position, position, 0.01);
});

test('a character that is put somewhere does not walk there', () => {
  const world = createScene(0, { n: 1, set: 1, id: 2 }, [0, 2, 0]);
  const other = world.current;
  world.make({ n: 1, set: 1, id: 3 });
  const { current } = world;
  current.move({ x: 0, y: 2, z: 500 });
  run(world, 1);
  current.move({ x: 0, y: 2, z: -20 }); // on the far side of the other one, in it
  run(world, 1);
  nearAll(current.position, [0, 2, -32], 1.5); // 12 units away from it is all it can do in one step (0x2fab40)
  assert.equal(other.position[0], 0);
});

test('one that stands in another and cannot walk round it makes room like the rest', () => {
  const world = createScene(0, { n: 1, set: 1, id: 2 }, [0, 2, 0]);
  world.make({ n: 1, set: 1, id: 3 });
  const { current } = world;
  current.collide('move', false);
  current.move({ x: 0, y: 2, z: 20 });
  run(world, 1);
  current.collide('move', true);
  current.position[2] -= 1; // a step of a clip, further in
  run(world, 1);
  assert.ok(current.position[2] > 25, `${current.position[2]}`);
});

test('who makes room: persons before objects, and never one without weight or below one that flies', () => {
  const ways = (first, second, z = 40) => {
    const world = createScene(0, first, [0, 2, 0]);
    const one = world.current;
    world.make(second);
    const two = world.current;
    two.move({ x: 0, y: 2, z });
    run(world, 1);
    return [one.position[2] !== 0, two.position[2] !== z];
  };
  const [person, object, fixed, flying] = [{ n: 1, set: 1 }, { n: 302 }, { n: 208 }, { n: 4 }];
  // One that has gone far enough leaves nothing to do for the next. In a frame it goes 12 units at most.
  assert.deepEqual(ways(person, { ...person, id: 2 }, 85), [true, false]);
  assert.deepEqual(ways(person, { ...person, id: 2 }), [true, true]);
  assert.deepEqual(ways(object, person, 95), [false, true]);
  assert.deepEqual(ways(fixed, person), [false, true]);
  assert.deepEqual(ways(person, flying), [false, true]);
});

test('a character makes little more room than it needs, also while it walks', () => {
  for (let z = 30; z < 34; z += 0.4) {
    const world = createScene(0, { n: 1, set: 1, id: 2 }, [0, 2, 0]);
    const other = world.current;
    world.make({ n: 1, set: 1, id: 3 });
    const { current } = world;
    current.play({ n: 10, loop: true });
    current.move({ x: 0, y: 2, z }); // walks into it, but stands in it already
    run(world, 1);
    current.play({ n: 1, loop: true, direct: true });
    run(world, 10);
    const wide = current.radius + other.radius;
    const apart = Math.hypot(current.position[0] - other.position[0], current.position[2] - other.position[2]);
    assert.equal(current.solids.touch(other.solids), null);
    assert.ok(apart <= wide + 1.5, `${apart} of ${wide}`); // half a step of 3 (0x2fab40)
  }
});

test('a character does not stay in a wall', () => {
  const world = createScene(1, { n: 1, set: 10 }, [2300, 20, 860]);
  const { current } = world;
  const inWall = () => current.solids.touch(world.place.walls) !== null;
  for (let side = -12; side <= 12; side += 4) {
    const [x, z] = [2401 + side, 604 + side]; // about in the middle of one, 49 and 44 to its sides
    current.move({ x, z });
    run(world, 20);
    const { position } = current;
    assert.ok(Math.abs(position[0] - 2401) > 49 || Math.abs(position[2] - 604) > 44);
    assert.equal(inWall(), false);
    run(world, 20);
    assert.deepEqual(current.position, position);
    // Not farther than it must: two units back is the wall again.
    const back = 1 - 2 / Math.hypot(position[0] - x, position[2] - z);
    current.placeSolids();
    current.goTo(x + (position[0] - x) * back, z + (position[2] - z) * back);
    assert.equal(inWall(), true);
  }
});

// Links

test('a figure that is tied to a place moves with it', () => {
  const world = createWorld(); // as in 108
  world.make({ n: 101, set: 10, simple: true, wait: true });
  assert.deepEqual(world.characters, []);
  world.makePlace(5);
  world.ready();
  assert.equal(world.characters.length, 1);
  const own = [3, -2, 5]; // its place counts from there
  world.current.move({ x: own[0], y: own[1], z: own[2] });
  assert.ok(world.current.linkTo({ part: 'Dummy_animetion', tag: 100 }));
  let start = null;
  let farthest = 0;
  for (let i = 0; i < 2870; i += 1) {
    run(world, 1);
    const { position } = world.current;
    nearAll(position, world.place.nodePosition([0, 0, 0], 100, 'Dummy_animetion').map((part, k) => part + own[k]), 1e-6);
    start ??= position;
    farthest = Math.max(farthest, Math.hypot(...position.map((part, k) => part - start[k])));
  }
  assert.ok(farthest > 100);
});

test('the world position of a node follows place, turn and size', () => {
  const world = createScene(0, { n: 101, set: 10, simple: true });
  run(world, 10);
  const { current } = world;
  const before = current.nodePosition([0, 0, 0], 800);
  current.move({ x: 100, y: 20, z: 30 });
  current.rotate({ y: 90 });
  current.resize({ x: 200, y: 200, z: 200 });
  const [x, y, z] = current.nodePosition([0, 0, 0], 800);
  nearAll([x, y, z], [100 + 2 * before[2], 20 + 2 * before[1], 30 - 2 * before[0]], 1e-3);
  near(current.edge, 0.5, 1e-9);
  current.thicken(0.4);
  near(current.edge, 0.2, 1e-9);
  current.resize({ x: 800, y: 800, z: 800 }); // 502, chr 1: `chredge` is forgotten
  near(current.edge, 0.25, 1e-9);
  assert.equal(current.nodePosition([0, 0, 0], 12345), null);
});

// Clips

test('persons go back to their default clip, others rest', () => {
  const world = createScene(1, { n: 1, set: 10 }, [1242, 21, 852]);
  const { current } = world;
  run(world, 3);
  assert.equal(current.busy, false); // the default clip has no end
  current.play({ n: 60 });
  assert.equal(current.busy, true);
  let steps = 0;
  for (; current.busy && steps < 1000; steps += 1) run(world, 1);
  assert.ok(steps > 20 && steps < 1000);
  const shape = () => [...current.pose('RootBox').rotations];
  const still = shape();
  run(world, 30);
  assert.notDeepEqual(shape(), still); // breathes again

  world.make({ n: 425, set: 1 });
  const effect = world.current;
  assert.equal(effect.play({ n: 99 }), false); // there is no such clip
  effect.play({ n: 1 });
  run(world, 1000);
  assert.equal(effect.busy, false);
  assert.ok(world.characters.includes(effect));
});

test('a command says how fast, from where to where and how often a clip goes', () => {
  const steps = (...requests) => {
    const options = requests.pop();
    const world = createScene(2, { n: 1, set: 1, ...options }, [0, 0, 0]);
    let count = 0;
    for (const request of requests) {
      world.current.play(request);
      if (request.now) run(world, 1);
    }
    for (; world.current.busy && count < 1000; count += 1) run(world, 1);
    return count;
  };
  const simple = { simple: true };
  assert.equal(steps({ n: 11 }, simple), 62); // one to begin, 60 frames, and one to see it is over
  assert.equal(steps({ n: 11, start: 10, end: 20, speed: 50 }, simple), 22);
  // With an endless clip playing and 11 behind it, 12 has to wait for 11, but not for a person.
  const queue = [{ n: 10, loop: true }, { n: 11, now: true }, { n: 12 }];
  assert.equal(steps(...queue, simple), 121);
  assert.equal(steps(...queue, {}), 62);
});

test('a tied person rests after its clip, another one breathes', () => {
  const world = createScene(5, { n: 1, set: 1 }, [0, 0, 0]);
  const { current } = world;
  const moves = () => {
    current.play({ n: 11, direct: true });
    run(world, 80);
    const before = [...current.pose('RootBox').rotations];
    run(world, 10);
    return before.some((part, i) => part !== current.pose('RootBox').rotations[i]);
  };
  assert.equal(moves(), true);
  current.play({ n: 11, direct: true });
  run(world, 2);
  assert.equal(current.busy, true);
  current.linkTo({ part: 'Dummy_animetion', tag: 100 });
  assert.equal(current.busy, false); // 0x2e03c0
  assert.equal(moves(), false);
});

test('a person goes back to rest within six frames after a clip', () => { // 0x2e0450
  const world = createScene(0, { n: 1, set: 1 });
  const { current } = world;
  const pose = () => [...current.pose('RootBox').rotations];
  const apart = (one, other) => Math.max(...one.map((part, i) => Math.abs(part - other[i])));
  run(world, 1);
  const rest = pose();
  current.play({ n: 11, direct: true });
  while (current.busy) run(world, 1);
  const end = pose();
  run(world, 1);
  assert.equal(apart(pose(), end), 0);
  const steps = [];
  for (let last = end, now; steps.length < 5; last = now) {
    run(world, 1);
    now = pose();
    steps.push(apart(now, last));
  }
  assert.ok(steps.every((step) => step > 0.05 && step < 0.1), `${steps}`);
  run(world, 1);
  near(apart(pose(), rest), 0, 1e-6);
});

test('a person walks on while the next clip is mixed in, a simple figure waits', () => {
  const way = (simple) => {
    const world = createScene(2, { n: 1, set: 1, simple }, [0, 2, 0]);
    const { current } = world;
    current.play({ n: 10, loop: true });
    run(world, 30);
    const [x, , z] = current.position;
    assert.ok(Math.hypot(x, z) > 20);
    current.play({ n: 1, loop: true, blend: 10, direct: true });
    run(world, 10);
    return Math.hypot(current.position[0] - x, current.position[2] - z);
  };
  assert.equal(way(true), 0);
  assert.ok(way(false) > 2);
});

test('meshes are counted from the last of each part, or found by their node', () => {
  const hidden = (n, options) => {
    const { current } = createScene(0, { n, set: 1 });
    assert.equal(current.show({ ...options, on: false }), true);
    return [...current.hidden];
  };
  // 106 has 0, 1 and 2 in its first part, the last at node 100, and one each in three more.
  assert.deepEqual([0, 2, 3, 5].map((skin) => hidden(106, { skin })[0]), [2, 0, 3, 5]);
  assert.deepEqual(hidden(106, { tag: 100 }), [2]);
  assert.deepEqual(hidden(110, { tag: 1045 }), [1]); // of two at that node
  const { current } = createScene(0, { n: 106, set: 1 });
  assert.equal(current.show({ skin: 6, on: false }), false);
  assert.equal(current.show({ tag: 101, on: false }), false);
  current.show({ on: false });
  assert.equal(current.visible, false);
});

test('a character that is made again plays on', () => {
  const world = createScene(1, { n: 101, set: 14 }, [1242, 21, 852]); // 106
  const { current } = world;
  current.play({ n: 2 });
  run(world, 5);
  const count = world.characters.length;
  world.make({ n: 3, id: 7, set: 10 });
  world.make({ n: 101, set: 14 });
  assert.equal(world.current, current);
  assert.equal(current.busy, true); // clip 2 goes on
  world.make({ n: 3 }); // without an id any will do
  assert.equal(world.characters.length, count + 1);
  assert.equal(world.current.id, 7);
  world.make({ n: 3, id: 8 });
  assert.equal(world.characters.length, count + 2);

  current.play({ n: 1 });
  world.make({ n: 101, set: 17 }); // other clips
  assert.equal(world.current, current);
  assert.equal(current.set, 17);
  run(world, 1);
  assert.equal(current.busy, false);
});

test('a character turns by the short way, to an angle or to where a point was', () => {
  const world = createScene(1, { n: 1, set: 13 }, [0, 0, 0]);
  const { current } = world;
  const turned = () => degreesOf(current.turn).y;
  const steps = () => {
    let count = 0;
    for (; current.busy && count < 100; count += 1) run(world, 1);
    return count;
  };
  current.rotate({ y: 170 });
  current.turnTo({ angle: -170 }); // 20 degrees, 10 in a step, and one step to see it is there
  assert.equal(steps(), 3);
  near(Math.abs(turned()), 170, 0.01);
  current.turnTo({ angle: 0 });
  assert.equal(steps(), 18);
  near(turned(), 0, 0.01);

  current.collide('height', false);
  current.move({ x: 0, y: 0, z: 0 });
  current.turnTo({ x: -100, z: 0 }); // to the left, when it looks along -z
  current.move({ z: 100 });
  steps();
  near(turned(), 90, 0.01);
});

test('the first clip cuts in, and a command without a clip counts as the first', () => {
  const world = createScene(1, { n: 425, set: 1 });
  const { current } = world;
  current.play({ n: 1, loop: true });
  run(world, 3);
  current.play({ direct: true });
  assert.equal(current.busy, false);
  current.play({ n: 1 });
  assert.equal(current.busy, true);
  current.play({}); // only waits
  assert.equal(current.busy, true);

  world.make({ n: 3, set: 10 });
  const person = world.current;
  run(world, 1);
  person.enqueue({ slot: 21 });
  person.play({});
  person.play({ n: 22 }); // so this one waits for 21
  run(world, 1);
  person.play({ direct: true }); // persons don't mind
  let steps = 1;
  for (; person.busy; steps += 1) run(world, 1);
  assert.ok(steps > 325 + 360, `${steps} steps`);
});

test('absurd numbers in a script do no harm', () => {
  const world = createScene(1, { n: 102, set: 32, slaves: { count: 2 ** 31, every: 1, blend: 'sub' } });
  world.current.ghost({ make: true });
  assert.equal(world.current.trail({ count: 2 ** 31, tags: [800, 801] }), true);
  run(world, 5);
  assert.equal(world.current.ghosts.list.length, 5);
  world.shake({ power: 5, attenuation: 0 });
  world.setSpeed(1, 1e15, 0);
  for (let i = 0; i < 5; i += 1) world.update(world.speed);
  assert.ok(world.camera.eye.every(Number.isFinite));
});

test('clips call for sounds, particles, effects and moving textures', () => {
  const heard = [];
  const world = createScene(2, { n: 214, set: 21 }, [0, 0, 0], { audio: { effect: (sound) => heard.push(sound) } }); // 201
  const props = new Set();
  let blowing = 0;
  for (const n of [60, 61, 62]) {
    world.current.play({ n, direct: true });
    for (let i = 0; i < 400; i += 1) {
      run(world, 1);
      for (const one of world.characters) if (one !== world.current) props.add(one.n);
      blowing += world.current.emitters.filter(({ state }) => state.count > 0 || state.particles?.length > 0).length;
    }
  }
  assert.deepEqual([...props].sort(), [411, 413, 416]);
  assert.ok(world.characters.length < 4); // they go when their clip is over
  assert.ok(heard.length > 0 && heard.every(({ n, volume }) => n > 0 && volume > 0 && volume <= 1));

  world.make({ n: 450, set: 1 });
  world.current.play({ n: 1 });
  run(world, 40);
  assert.deepEqual([...world.current.textures.keys()].sort(), [100, 101, 102, 103]);
  const [now] = world.current.textures.values();
  run(world, 10);
  near(world.current.textures.get(100) - now, 10, 1e-6);
  run(world, 400);
  assert.equal(world.current.textures.get(100), 160);
});

test('a ribbon stays behind a moving figure, and copies follow it', () => {
  const world = createScene(2, { n: 105, set: 48, simple: true }); // 408
  const { current } = world;
  run(world, 2);
  const tags = [...current.model.data.clumps.flatMap(({ bones }) => bones.map(({ id }) => id))].filter((id) => id > 0).slice(0, 2);
  assert.ok(current.trail({ id: 0, count: 10, tags, blend: 'add', color: [1, 0, 0, 1] }));
  assert.equal(current.trail({ id: 0, count: 10, tags: [1, 99999] }), false);
  for (let i = 0; i < 20; i += 1) {
    current.move({ x: i * 10 });
    run(world, 1);
  }
  const [{ points, count }] = current.trails;
  assert.equal(points.length, count * 6);
  near(points[points.length - 6] - points[0], (count - 1) * 10, 15);

  assert.equal(current.ghost({ make: true }), false);
  world.make({ n: 101, id: 5, set: 10, slaves: { count: 4, every: 3, blend: 'add' } }); // as in 306
  const look = { shift: 0, colors: [[1, 1, 1, 1], [0, 0, 0, 0]], scales: [[1, 1, 1], [2, 2, 2]] };
  assert.ok(world.current.ghost({ ...look, make: true }));
  run(world, 30);
  const { list } = world.current.ghosts;
  assert.ok(list.every((copy) => copy.pose('RootBox')));
  nearAll(list.map(({ scale }) => scale[0]), [2, 5 / 3, 4 / 3, 1]); // the oldest first
  nearAll(list.map(({ color }) => color[0]), [0, 1 / 3, 2 / 3, 1]);
});

test('copies are taken in slow motion too, and a ribbon goes on and off with the clip', () => {
  const world = createScene(2, { n: 101, set: 10, slaves: { count: 9, every: 3, blend: 'add' } });
  world.current.ghost({ make: true });
  for (let i = 0; i < 14; i += 1) world.update(0.7); // each fifth step
  assert.equal(world.current.ghosts.list.length, 2);

  world.make({ n: 105, set: 48 }); // 408
  const { current } = world;
  current.trail({ count: 5, tags: [199, 198] });
  current.play({ n: 12 });
  const [{ points, shown }] = current.trails;
  const on = [];
  for (let frame = 0; frame < 300; frame += 1) {
    run(world, 1);
    if (shown.at(-1) !== on.length % 2) on.push(frame);
    assert.ok(Math.hypot(...[0, 1, 2].map((i) => points.at(i - 6) - points.at(i - 3))) > 1, 'both ends are always followed');
  }
  assert.deepEqual(on, [184, 217, 255, 288]); // the events of the clip, and the first time a step later
});

// The place's own effects

test('bubbles, rings in water and clouds', () => {
  const count = (world, n) => world.characters.filter((one) => one.n === n).length;
  const deep = createWorld();
  deep.makePlace(7);
  run(deep, 1);
  assert.equal(count(deep, 409), 30);
  run(deep, 600);
  assert.equal(count(deep, 409), 30);
  deep.removePlace();
  assert.equal(deep.characters.length, 0);
  assert.equal(deep.camera, null);

  const lake = createScene(10, { n: 104, set: 51 }, [500, 42, 800]);
  let rings = 0;
  for (let i = 0; i < 300; i += 1) {
    if (i === 100) lake.current.move({ x: 0, y: 0, z: 0 });
    run(lake, 1);
    rings = Math.max(rings, count(lake, 419));
  }
  assert.ok(rings > 0);

  const sky = createWorld();
  sky.makePlace(12);
  let clouds = 0;
  for (let i = 0; i < 1500; i += 1) {
    run(sky, 1);
    clouds = Math.max(clouds, count(sky, 422));
  }
  assert.ok(clouds >= 1);
});

// Filters and time

test('Shinji stays in the middle of the bubbles, and all that is there goes with him', () => {
  // 504 puts him and Kaworu at 50. Its camera looks at them at 0, and for clip 8, which goes 168.7 ahead, back at Kaworu.
  const sea = createScene(7, { n: 4, set: 52 }, [50, 0, 0]);
  const [kaworu] = sea.characters;
  for (const character of [kaworu, sea.current]) for (const part of ['height', 'move']) character.collide(part, false);
  run(sea, 1);
  nearAll(kaworu.position, [50, 0, 0], 0);
  sea.make({ n: 1, set: 1, simple: true });
  const still = sea.current;
  still.move({ x: 7, y: 7, z: 7 });
  sea.make({ n: 5, set: 52 });
  const shinji = sea.current;
  for (const part of ['height', 'move']) shinji.collide(part, false);
  shinji.move({ x: 50, y: 0, z: 0 });
  const bubble = sea.characters.find(({ n }) => n === 409);
  const before = [...bubble.position];
  run(sea, 1);
  nearAll(shinji.position, [0, 0, 0], 0);
  nearAll(kaworu.position, [0, 0, 0], 0);
  nearAll(still.position, [7, 7, 7], 0);
  nearAll([bubble.position[0], bubble.position[2]], [before[0] - 50, before[2]], 1);

  shinji.play({ n: 8, direct: true });
  run(sea, 700);
  nearAll(shinji.position, [0, 0, 0], 0);
  nearAll(kaworu.position, [-168.7, 0, -10], 0.1);

  const room = createScene(0, { n: 5, set: 52 }, [50, 0, 0]);
  run(room, 1);
  near(room.current.position[0], 50, 0);
});

test('filters show at once and move softly', () => {
  const world = createWorld();
  world.makePlace(0);
  assert.equal(world.animateFilter('focus_alpha', 0, 1, 10), false); // there is none
  world.setBlur({ color: [1, 1, 2], alpha: 0.5 });
  assert.deepEqual(world.blur, { color: [1, 1, 1], alpha: 0.5 });
  world.animateFilter('blur_alpha', 0, 1, 10);
  assert.equal(world.blur.alpha, 0);
  const seen = [];
  for (let i = 0; i < 12; i += 1) {
    run(world, 1);
    seen.push(world.blur.alpha);
  }
  nearAll(seen, [0, 0.028, 0.104, 0.216, 0.352, 0.5, 0.648, 0.784, 0.896, 0.972, 1, 1], 1e-9);
  world.setFocus({ x: 2, add: true, color: [1, 0, 0], alpha: 3 });
  assert.deepEqual(world.focus, { x: 2, y: 1.5, multiple: 1, add: true, color: [1, 0, 0], alpha: 1.99 });
  world.setFocus({ y: 3, color: [0, 0, 0], alpha: 1 });
  assert.deepEqual([world.focus.x, world.focus.y, world.focus.add], [2, 3, true]);
  world.animateFilter('focus_alpha', 0, 3, 10);
  run(world, 6);
  world.setFocus({ color: [0, 0, 0], alpha: 1 }); // the movement goes on (0x285170)
  assert.equal(world.focus.alpha, 1);
  run(world, 5);
  assert.equal(world.focus.alpha, 1.99);
  world.animateFilter('focus_alpha', 0, 1, 10);
  world.setFocus(null);
  world.setFocus({ color: [0, 0, 0], alpha: 1 });
  run(world, 3);
  assert.equal(world.focus.alpha, 1);

  world.setBlur(null);
  world.animateFilter('blur_alpha', 0, 1, 10); // for the next blur (0x284fe0)
  run(world, 6);
  assert.equal(world.blur, null);
  world.setBlur({ color: [1, 1, 1], alpha: 0.2 });
  assert.equal(world.blur.alpha, 0.2);
  run(world, 1);
  near(world.blur.alpha, 0.648, 1e-9);
  world.setBlur(null);
  world.setFocus(null);
  run(world, 1);
  assert.deepEqual([world.blur, world.focus], [null, null]);

  world.setFog({ color: [1, 1, 1], near: 1, far: 2 });
  world.makePlace(1); // fog belongs to the camera (0x299de0)
  assert.equal(world.fog, null);
});

test('the clock slows down and comes back', () => {
  const world = createWorld();
  world.makePlace(0);
  assert.equal(world.speed, 1);
  world.setSpeed(0.2, 1, 50);
  const speeds = [];
  while (world.speed !== 1 || speeds.length === 0) {
    world.update(world.speed);
    speeds.push(world.speed);
  }
  assert.equal(speeds.length, 51); // it begins in the step after the one with the command
  assert.ok(speeds[0] === 0.2 && speeds.every((speed, i) => i === 0 || speed > speeds[i - 1]));
});

// Files

/** Everything that can be seen of a world is a number, and turns have the length 1. */
function check(world, note) {
  const finite = (list) => list.every(Number.isFinite);
  for (const one of world.characters) {
    assert.ok(finite(one.position) && finite(one.scale) && Number.isFinite(one.edge), `${note}: ${one.n}`);
    near(Math.hypot(...one.turn), 1, 1e-6);
    for (const { name } of one.model.data?.clumps ?? []) {
      const pose = one.pose(name);
      if (!pose) continue;
      assert.ok(finite(pose.positions) && (!pose.scales || finite(pose.scales)), `${note}: ${one.n} ${name}`);
      for (let i = 0; i < pose.rotations.length; i += 4) near(Math.hypot(...pose.rotations.subarray(i, i + 4)), 1, 0.001);
    }
    for (const { matrix } of one.emitters) assert.ok(finite([...matrix]), `${note}: emitter of ${one.n}`);
  }
  if (world.camera) assert.ok(finite(world.camera.eye) && finite(world.camera.target), `${note}: camera`);
}

/** The characters among the files of a cutscene, with their clip set and clips. */
function castOf(files) {
  const cast = new Map();
  for (const path of files) {
    const [, n, set, clip] = /^chr\/(\d+)\/a(\d+)\/\d+_(\d+)\.rp2$/.exec(path) ?? [];
    if (!n || !readData(path)) continue;
    const key = `${n} ${set}`;
    if (!cast.has(key)) cast.set(key, { n: Number(n), set: Number(set), clips: [] });
    cast.get(key).clips.push(Number(clip));
  }
  return [...cast.values()];
}

test('every character of every cutscene can play all its clips', () => {
  let characters = 0;
  for (const [scene, text] of scripts) {
    for (const { n, set, clips } of castOf(filesOfCutscene(text, assets).files)) {
      const world = createScene(1, { n, set }, [615, 30, 428]);
      characters += 1;
      clips.forEach((clip, i) => {
        assert.ok(world.current.play({ n: clip, blend: i % 2 ? 6 : 0, direct: true }));
        run(world, Math.ceil(300 / clips.length));
        check(world, `${scene} clip ${clip}`);
      });
    }
  }
  assert.ok(characters >= 200, `only ${characters}`);
});

test('characters ask for no file and no sound that was not announced', () => {
  for (const [scene, text] of scripts.filter(([name]) => ['204', '405', '512'].includes(name))) {
    const asked = new Set();
    const heard = new Set();
    const own = new Assets((path) => {
      asked.add(path);
      return readData(path);
    });
    const announced = filesOfCutscene(text, assets);
    assert.ok(announced.ready);
    const world = new World({ assets: own, audio: { effect: ({ n }) => heard.add(n) } });
    for (const { n, set, clips } of castOf(announced.files)) {
      world.make({ n, set });
      for (const clip of clips) world.current.play({ n: clip });
      run(world, 600);
    }
    assert.ok(asked.size > 20);
    for (const path of asked) assert.ok(announced.files.has(path), `${scene}: ${path}`);
    for (const n of heard) assert.ok(announced.sounds.has(n), `${scene}: sound ${n}`);
  }
});

test('the files of a cutscene are found in its script and in the files themselves', () => {
  for (const [scene, text] of scripts) {
    const files = filesOfCutscene(text, assets);
    assert.ok(files.ready);
    for (const path of files.pictures) assert.ok(readData(path), `${scene}: ${path}`);
  }
  const wanted = filesOfCutscene('<mapmake n=12> // <chrmake n=1 anm=1>\n<chrmake n=214 anm=21><chranm n=60 loop><se n=1013 nowait>', assets);
  assert.ok(wanted.ready); // looks into the files
  const { files, sounds } = wanted;
  for (const path of ['map/012/012.hat', 'chr/214/a21/214_060.rp2', 'chr/413/mod/413.rp2', 'chr/413/a01/413_001.rp2', 'chr/419/a01/419_002.rp2',
    'chr/422/a01/422_001.rp2', 'chr/436/a01/436_001.rp2', 'prm/chrparam.hpd']) assert.ok(files.has(path), path);
  assert.ok(sounds.has(1013) && sounds.size > 1);
  assert.ok(![...files].some((path) => path.startsWith('chr/001/')));
});

/** Goes through most commands without looking at what they do. */
function playAround(world) {
  world.makePlace(12);
  world.make({ n: 101, set: 10, slaves: { count: 3, every: 2, blend: 'add' } });
  const { current } = world;
  current?.move({ x: 10, y: 500 });
  current?.rotate({ y: 40 });
  current?.turnTo({ angle: 100 });
  current?.play({ n: 60, blend: 5 });
  current?.show({ tag: 100, on: false });
  current?.ghost({ shift: 0, colors: [[1, 1, 1, 1], [1, 1, 1, 0]], scales: [[1, 1, 1], [1, 1, 1]], make: true });
  world.linkCamera({ character: true, tag: 900 });
  world.shake({ power: 10 });
  for (let i = 0; i < 40; i += 1) {
    world.update(1);
    check(world, 'around');
  }
}

test('a character without a model is gone at once', () => {
  const world = createWorld();
  world.make({ n: 1, set: 1 });
  world.make({ n: 37 });
  assert.equal(world.current, null);
  assert.deepEqual(world.characters.map(({ n }) => n), [1]);
  assert.equal(world.loading, false);
});

test('it goes on without any files', () => {
  const world = new World({ assets: new Assets(() => null) });
  playAround(world);
  assert.equal(world.loading, false);
  assert.equal(world.characters.length, 0); // no model, no character (0x2f6ed0)
  assert.equal(world.current, null);
});

test('files may come late', async () => {
  const waiting = [];
  const late = new Assets((path) => new Promise((done) => { waiting.push(() => done(readData(path))); }));
  const world = new World({ assets: late });
  playAround(world);
  const { current } = world;
  assert.ok(current && world.loading);
  assert.equal(current.busy, true);
  while (waiting.length) {
    waiting.shift()();
    await null; // for the promise
    await null;
    world.update(1);
    check(world, 'late');
  }
  assert.equal(world.loading, false);
  assert.ok(current.pose('RootBox') && world.characters.includes(current));
  assert.equal(typeOf(current.n), 5);
  for (let i = 0; i < 1000 && current.busy; i += 1) world.update(1);
  assert.equal(current.busy, false);
});
