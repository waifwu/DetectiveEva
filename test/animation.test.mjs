import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { Matrix4, Quaternion, Vector3 } from '../web/vendor/three/three.module.js';
import {
  ROOT_BONE, Skeleton, blendPoses, boneMatrix, countFrames, createPose, readAnimations, readUvAnimations, samplePose, sampleUv,
} from '../formats/animation.mjs';
import { createTrack, limitTime, readCurves, sampleCurve } from '../formats/curves.mjs';
import { ClipPlayer, SequencePlayer, readSequence } from '../formats/sequence.mjs';
import { GAME } from './files.mjs';

const DATA = join(GAME, 'data', 'DATA01', 'd');
const files = readdirSync(DATA, { recursive: true }).sort();
const read = (path) => readFileSync(join(DATA, path));
const near = (a, b, most = 1e-5) => assert.ok(Math.abs(a - b) <= most, `${a} is not ${b}`);
const nearAll = (a, b, most) => [...b].forEach((value, i) => near(a[i], value, most));

/** Where every group of a model starts, and the bones in it. A small reader, to check the others. */
function readBoneIds(path) {
  const data = read(path);
  const parts = [];
  const walk = (at, end, name) => {
    while (at + 12 <= end) {
      const [type, size] = [data.readUInt32LE(at), data.readUInt32LE(at + 4)];
      const body = at + 12;
      if (type === 0x29) name = data.toString('latin1', body + 16, body + size).split('\0')[0];
      if (type === 0x10) parts.push({ name, bones: [] });
      if (type === 0x11e && data.readUInt32LE(body + 8)) {
        const count = data.readUInt32LE(body + 8);
        parts.at(-1).bones = Array.from({ length: count }, (_, i) => data.readInt32LE(body + 20 + i * 12));
      }
      if (type === 0x10 || type === 0x0e || type === 0x03) walk(body, body + size, name);
      at = body + size;
    }
  };
  walk(0, data.length, '');
  return parts;
}

const modelOf = (path) => {
  const [kind, number] = path.split('/');
  return kind === 'map' ? path : `${kind}/${number}/mod/${number}.rp2`;
};

test('all 1,892 animations fit their models, with whole tracks and unit rotations', () => {
  const misfits = [];
  const nameless = [];
  const models = new Map();
  let count = 0;
  for (const path of files.filter((name) => name.endsWith('.rp2'))) {
    for (const { name, duration, tracks } of readAnimations(read(path))) {
      count += 1;
      for (const { times, rotations } of tracks) {
        assert.equal(times[0], 0);
        assert.equal(times.at(-1), Math.fround(duration), path);
        assert.ok(times.every((time, i) => i === 0 || time > times[i - 1]), `${path}: times do not rise`);
        for (let i = 0; i < rotations.length; i += 4) near(Math.hypot(...rotations.subarray(i, i + 4)), 1, 1e-4);
      }
      const model = modelOf(path);
      if (!models.has(model)) models.set(model, existsSync(join(DATA, model)) ? readBoneIds(model) : []);
      const part = models.get(model).find((one) => one.name === name);
      if (!part) nameless.push(path);
      else if (part.bones.length !== tracks.length) misfits.push(path);
    }
  }
  assert.equal(count, 1892);
  assert.deepEqual(misfits, [
    'chr/003/a11/003_009.rp2', 'chr/007/a54/007_004.rp2', 'chr/008/a54/007_003.rp2', 'chr/101/a01/101_050.rp2',
    'chr/104/a44/102_006.rp2', 'chr/104/a44/102_007.rp2', 'chr/301/a01/301_009.rp2', 'chr/448/a01/448_002.rp2',
  ]);
  assert.deepEqual(nameless, [
    'chr/502/a01/502_001.rp2', 'chr/506/a01/506_001.rp2', 'chr/506/a41/506_006.rp2',
    'chr/506/a43/506_002.rp2', 'chr/506/a43/506_003.rp2',
  ]);
});

test('rotations and matrices are the ones three.js uses', () => {
  const [animation] = readAnimations(read('chr/440/a01/440_002.rp2'));
  const pose = samplePose(animation, 0.3, createPose(animation.tracks.length, true));
  for (let bone = 0; bone < animation.tracks.length; bone += 1) {
    const expected = new Matrix4().compose(
      new Vector3().fromArray(pose.positions, bone * 3),
      new Quaternion().fromArray(pose.rotations, bone * 4),
      new Vector3().fromArray(pose.scales, bone * 3),
    );
    nearAll(boneMatrix(pose, bone), expected.elements, 1e-3);
  }
  // A quarter turn around z brings x to y, in the game's own rows too: right becomes (0, 1, 0).
  const turn = createPose(1);
  turn.rotations.set([0, 0, Math.SQRT1_2, Math.SQRT1_2]);
  nearAll(boneMatrix(turn, 0), [0, 1, 0, 0, -1, 0, 0, 0]);
});

test('poses go through the keys and turn the short way', () => {
  const [animation] = readAnimations(read('chr/001/a01/001_001.rp2'));
  const pose = createPose(animation.tracks.length);
  const { times, rotations, positions } = animation.tracks[3];
  const key = times.length >> 1;
  samplePose(animation, times[key], pose);
  nearAll(pose.rotations.subarray(12, 16), rotations.subarray(key * 4, key * 4 + 4));
  nearAll(pose.positions.subarray(9, 12), positions.subarray(key * 3, key * 3 + 3));

  const [from, to] = [createPose(1), createPose(1)];
  to.rotations.set([0, 0, -Math.SQRT1_2, -Math.SQRT1_2]); // a quarter turn, written the long way
  const half = blendPoses(from, to, 0.5, createPose(1));
  nearAll(half.rotations, [0, 0, Math.sin(Math.PI / 8), Math.cos(Math.PI / 8)]);

  // Before the start and after the end it stays as it is there (0x2a2c30).
  const at = (time) => [...samplePose(animation, time, pose).rotations, ...pose.positions];
  assert.deepEqual(at(-1), at(0));
  assert.deepEqual(at(animation.duration + 1), at(animation.duration));
});

test('damaged animation files throw', () => {
  const whole = read('chr/001/a01/001_001.rp2');
  assert.throws(() => readAnimations(whole.subarray(0, 500)));
  assert.deepEqual(readAnimations(new Uint8Array(0)), []);
  const broken = Buffer.from(whole);
  broken.writeUInt32LE(0xffffff, broken.indexOf(Buffer.from([0x1b, 0, 0, 0])) + 20); // the number of keys
  assert.throws(() => readAnimations(broken));
});

/** A player with made-up clips of so many frames. `log` gets what it asks for. */
function play(lengths, sequences = []) {
  const log = [];
  const player = new ClipPlayer({
    length: (slot) => lengths[slot] ?? 0,
    begin: (slot, blend) => log.push(`begin ${slot} ${blend}`),
    show: (frame, mode) => log.push(`${mode} ${frame}`),
    sequence: new SequencePlayer(sequences, (event) => log.push(event.type === 'jump' ? 'jump' : event.id)),
  });
  const run = (steps) => {
    log.length = 0;
    for (let i = 0; i < steps; i += 1) player.update();
    return log.join(', ');
  };
  return { player, run };
}

test('queued clips follow each other, endless ones are replaced', () => {
  const { player, run } = play({ 4: 2.5, 5: 10 });
  player.request({ slot: 4 });
  player.request({ slot: 5, loops: -1 });
  assert.equal(run(1), 'begin 4 0, start 0');
  assert.equal(run(2), 'move 1, move 2');
  // Half a step is left over. The next clip gets it, and a whole step more.
  assert.equal(run(1), 'move 2.5, begin 5 0, start 0, move 1.5');
  assert.equal(player.done, true);
  assert.equal(run(9), 'move 2.5, move 3.5, move 4.5, move 5.5, move 6.5, move 7.5, move 8.5, move 9.5, end 10, move 0.5');
  player.request({ slot: 4 });
  assert.equal(player.current.slot, 4);
  run(10);
  assert.equal(player.current, null);
  assert.equal(player.request({ slot: 9 }), false);
});

test('an endless clip that has not started holds up the ones behind it', () => {
  for (const fighter of [false, true]) {
    // btl/102 lines 266 and 267 and btl/509 lines 1485 and 1486: both asked for in one step.
    const same = play({ 4: 10, 5: 3 });
    same.player.request({ slot: 5, loops: -1 }, { fighter, direct: true });
    same.player.request({ slot: 4 }, { fighter });
    assert.equal(same.run(9), 'begin 5 0, start 0, move 1, move 2, move 3, end 3, move 1, move 2, move 3, end 3, move 1, move 2');
    same.player.request({ slot: 4 }, { fighter }); // now 5 gives way, to the 4 that waited or to the new one
    assert.equal(same.run(2), 'begin 4 0, start 0, move 1');
    assert.equal(same.player.current.slot, 4);

    // btl/509 lines 805 to 807: the endless clip still waits for the one before it.
    const behind = play({ 7: 5, 23: 4, 26: 2 });
    behind.player.request({ slot: 23 }, { fighter });
    behind.run(2);
    behind.player.request({ slot: 26, loops: -1 }, { fighter });
    behind.player.request({ slot: 7, loops: -1 }, { fighter });
    behind.run(50);
    assert.equal(behind.player.current.slot, 26);
  }
});

test('comp mixes with the pose before, and then the clip starts', () => {
  const { player, run } = play({ 1: 10, 2: 10 });
  player.request({ slot: 1, loops: -1, blend: 5 });
  assert.equal(run(1), 'begin 1 0, start 0'); // nothing to mix with yet
  player.request({ slot: 2, blend: 2 });
  assert.equal(run(4), 'begin 2 2, start -2, start -1, move 0, move 1');
  player.request({ slot: 1, start: 4, end: 6 }, { direct: true });
  assert.equal(run(3), 'begin 1 0, start 4, move 5, move 6');
  assert.equal(player.done, false);
  assert.equal(run(1), 'move 6');
  assert.equal(player.done, true);

  // Its start is shown on the way (0x28874c). Backwards the mixing goes forward all the same.
  player.request({ slot: 2, blend: 1.5 });
  assert.equal(run(3), 'begin 2 1.5, start -1.5, start -0.5, start 0, move 0.5');
  player.request({ slot: 1, blend: 2, speed: -1 }, { direct: true });
  assert.equal(run(4), 'begin 1 2, start -2, start -1, move 0, move 0');
  player.request({ slot: 1, start: 4, end: 4 });
  assert.equal(run(1), '');
  assert.equal(player.current, null);
});

test('the very first clip has no pose before it to mix with', () => {
  const { player, run } = play({ 1: 10, 2: 10 });
  player.request({ slot: 1, blend: 4 });
  assert.equal(run(2), 'begin 1 0, start 0, move 1');
  player.request({ slot: 2, blend: 4 }, { direct: true });
  assert.equal(run(2), 'begin 2 4, start -4, start -3');
});

test('events fire once, in their order, at the end too, and can jump', () => {
  const sound = (id) => ({ type: 'sound', id });
  const { player, run } = play({ 1: 4 }, [null, [
    { frame: -(2 ** 31), events: [sound('before')] },
    { frame: 2, events: [sound('b')] },
    { frame: 1, events: [sound('a')] },
    { frame: 2 ** 31, events: [sound('after')] },
  ]]);
  player.request({ slot: 1, loops: 1 });
  assert.equal(run(4), 'begin 1 0, before, start 0, move 1, b, a, move 2, move 3');
  assert.equal(run(4), 'move 4, before, end 4, move 1, b, a, move 2, move 3');
  assert.equal(run(2), 'move 4, move 4, after');

  const loop = play({ 1: 30 }, [null, [{ frame: 3, events: [{ type: 'jump', frame: 1 }] }]]);
  loop.player.request({ slot: 1 });
  assert.equal(loop.run(5), 'begin 1 0, start 0, move 1, move 2, jump, move 3, jump 1, move 1, move 2');
});

test('a step ends, however damaged the file or the script', () => {
  const jump = (frame, to) => ({ frame, events: [{ type: 'jump', frame: to }] });
  for (const blocks of [[jump(3, 3)], [jump(3, 5), jump(5, 3)], [jump(5, 3), jump(3, 1)]]) {
    const { player, run } = play({ 1: 30 }, [null, blocks]);
    player.request({ slot: 1 });
    run(20);
    assert.ok(player.time >= 0 && player.time <= 30, `${player.time}`);
  }
  const fast = play({ 1: 30 });
  fast.player.request({ slot: 1, loops: -1, speed: 1e12 });
  fast.run(3);
  assert.equal(fast.player.current.slot, 1);
});

test('the root bone carries the character', () => {
  const path = 'chr/001/a01/001_010.rp2';
  const [animation] = readAnimations(read(path));
  const [{ name, bones }] = readBoneIds(modelOf(path));
  const root = bones.indexOf(ROOT_BONE);
  const skeleton = new Skeleton([{ name, bones: bones.length, root }]);
  const player = new ClipPlayer({
    length: () => countFrames([animation]),
    begin: (slot, blend) => skeleton.begin([animation], blend),
    show: (frame, mode) => skeleton.show(frame, mode),
  });
  player.request({ slot: 2, loops: 2 });
  while (player.current) player.update();
  const { positions } = animation.tracks[root];
  const way = positions.subarray(-3);
  assert.ok(Math.hypot(...way) > 1, 'a clip that walks');
  nearAll(skeleton.position, way.map((n) => n * 3), Math.hypot(...way) * 1e-3);
  assert.deepEqual([...skeleton.pose(name).positions.subarray(root * 3, root * 3 + 3)], [0, 0, 0]);
});

test('the root bone turns the character first, then the way goes along, as large as the character', () => { // 0x2889e0
  const H = Math.SQRT1_2;
  const tracks = [{ times: new Float32Array([0, 1]), rotations: new Float32Array([0, 0, 0, 1, 0, H, 0, H]), positions: new Float32Array([0, 0, 0, 0, 0, 10]), scales: null }];
  const skeleton = new Skeleton([{ name: 'RootBox', bones: 1, root: 0 }]);
  skeleton.rotation = [H, 0, 0, H];
  skeleton.scale = [1, 1, 2];
  skeleton.begin([{ name: 'RootBox', duration: 1, tracks }]);
  skeleton.show(0, 'start');
  skeleton.show(60);
  nearAll(skeleton.rotation, [0.5, 0.5, 0.5, 0.5]);
  nearAll(skeleton.position, [20, 0, 0], 1e-4);
});

test('the size a clip gives the root bone does not count, that of other bones does', () => { // 0x2889e0
  const still = { times: new Float32Array(1), rotations: new Float32Array([0, 0, 0, 1]), positions: new Float32Array(3) };
  const tracks = [2.54, 3].map((size) => ({ ...still, scales: new Float32Array(3).fill(size) }));
  const skeleton = new Skeleton([{ name: 'RootBox', bones: 2, root: 0 }]);
  for (const blend of [0, 4]) {
    skeleton.begin([{ name: 'RootBox', duration: 1, tracks }], blend);
    for (const frame of [-blend, 0, 10]) skeleton.show(frame, 'start');
    nearAll([...skeleton.pose('RootBox').scales], [1, 1, 1, 3, 3, 3]);
  }
});

test('a clip for other bones leaves the figure as it is', () => {
  const clip = (bones) => [{
    name: 'RootBox',
    duration: 1,
    tracks: Array.from({ length: bones }, () => ({ times: new Float32Array(1), rotations: new Float32Array([1, 0, 0, 0]), positions: new Float32Array([1, 2, 3]), scales: null })),
  }];
  const skeleton = new Skeleton([{ name: 'RootBox', bones: 2 }]);
  for (const bones of [1, 3]) {
    skeleton.begin(clip(bones));
    skeleton.show(0, 'start');
    assert.equal(skeleton.movedPose('RootBox'), null);
  }
  skeleton.begin(clip(2));
  skeleton.show(0, 'start');
  assert.deepEqual([...skeleton.movedPose('RootBox').positions], [1, 2, 3, 1, 2, 3]);
});

test('while a clip is mixed in, the character goes on', () => {
  const walk = (name, way) => [{
    name,
    duration: 1,
    tracks: [{ times: new Float32Array([0, 1]), rotations: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1]), positions: new Float32Array([0, 0, 0, ...way]), scales: null }],
  }];
  const skeleton = new Skeleton([{ name: 'RootBox', bones: 1, root: 0 }]);
  skeleton.begin(walk('RootBox', [0, 0, 120])); // 2 units a frame
  skeleton.show(0, 'start');
  skeleton.show(10);
  nearAll(skeleton.position, [0, 0, 20]);
  skeleton.glide(1); // nothing is mixed in
  nearAll(skeleton.position, [0, 0, 20]);
  skeleton.begin(walk('RootBox', [240, 0, 0]), 4); // 4 units a frame, to the side
  for (let frame = -4; frame < 0; frame += 1) {
    skeleton.show(frame, 'start');
    skeleton.glide(1);
  }
  nearAll(skeleton.position, [0 + 1 + 2 + 3, 0, 20 + 2 + 1.5 + 1 + 0.5], 1e-4);

  skeleton.begin(walk('RootBox', [0, 0, 0]), 4); // to a stop, but another one comes in between
  skeleton.show(-2, 'start');
  skeleton.glide(0);
  const from = [...skeleton.position];
  skeleton.begin(walk('RootBox', [0, 0, 0]), 2);
  for (const [frame, way] of [[-2, [1.5, 0, 0.25]], [-1, [1.5 + 0.75, 0, 0.25 + 0.125]]]) {
    skeleton.show(frame, 'start');
    skeleton.glide(1);
    nearAll(skeleton.position.map((part, i) => part - from[i]), way, 1e-4);
  }
});

test('a clip that comes after another goes on twice in the step it begins in', () => { // the loop of 0x288110
  const walk = (way) => [{
    name: 'RootBox',
    duration: 10 / 60,
    tracks: [{ times: new Float32Array([0, 10 / 60]), rotations: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1]), positions: new Float32Array([0, 0, 0, ...way]), scales: null }],
  }];
  const clips = [walk([0, 0, 20]), walk([40, 0, 0])]; // 2 units a frame, then 4 to the side
  const skeleton = new Skeleton([{ name: 'RootBox', bones: 1, root: 0 }]);
  const player = new ClipPlayer({
    length: () => 10,
    begin: (slot, blend) => skeleton.begin(clips[slot], blend),
    show: (frame, mode) => skeleton.show(frame, mode),
    glide: (frames) => skeleton.glide(frames),
  });
  player.add({ slot: 0 });
  player.add({ slot: 1, blend: 4 });
  for (let i = 0; i < 11; i += 1) player.update();
  nearAll(skeleton.position, [0, 0, 20], 1e-4);
  player.update(); // begins at -4 and goes on to -2
  assert.equal(player.time, -2);
  nearAll(skeleton.position, [2, 0, 20 + 2 + 1], 1e-4);
});

test('all texture animations read, and materials ask for them by name', () => {
  let count = 0;
  for (const path of files.filter((name) => name.endsWith('.rp2') && (name.includes('/mod/') || name.startsWith('map')))) {
    const data = read(path);
    for (const animation of readUvAnimations(data)) {
      count += 1;
      const { name, duration, tracks } = animation;
      assert.equal(tracks.length, 1);
      assert.equal(tracks[0].channel, 0);
      assert.equal(tracks[0].times.at(-1), Math.fround(duration), path);
      assert.ok(data.indexOf(name, data.indexOf(name) + 1) > 0, `${path}: no material uses ${name}`);
      assert.ok(sampleUv(animation, 5).every(Number.isFinite));
    }
  }
  assert.equal(count, 52);
  const [item] = readUvAnimations(read('win/029/mod/029.rp2'));
  nearAll(sampleUv(item, 10), [1, 0, 0, 1, 0, 0.255]);
  nearAll(sampleUv(item, 15, { repeat: true }), [1, 0, 0, 1, 0, 0.1275]);
});

test('texture animations turn around the middle', () => {
  const values = new Float32Array([Math.PI / 2, 2, 1, 0, 0, 0]);
  const animation = { turning: true, duration: 1, tracks: [{ channel: 0, times: new Float32Array(1), values }] };
  const [a, b, c, d, e, f] = sampleUv(animation, 0);
  const move = (u, v) => [a * u + c * v + e, b * u + d * v + f];
  nearAll(move(0.25, 0.5), [0.5, 0.5]); // scaled to the middle first
  nearAll(move(0.5, 0.5), [0.5, 1]);
});

test('all 85 sequences read to the end', () => {
  const found = files.filter((name) => name.endsWith('.asd'));
  const events = found.flatMap((path) => readSequence(read(path)).flatMap((blocks) => blocks ?? []).flatMap((block) => block.events));
  assert.equal(found.length, 85);
  assert.equal(events.length, 2031);
  assert.equal(events.filter(({ type }) => type === 'sound').length, 580);
  const [fish] = readSequence(read('chr/450/a01/animseq.asd')).filter(Boolean);
  assert.deepEqual(fish[0].events[0], { type: 'moveTexture', node: 100, from: 0, to: 160 });
  assert.throws(() => readSequence(read('chr/450/a01/animseq.asd').subarray(0, 40)));
});

test('all 267 curve files read and pass through their keys', () => {
  const found = files.filter((name) => name.endsWith('.han'));
  assert.equal(found.length, 267);
  const channels = {};
  for (const path of found) {
    const { duration, tracks } = readCurves(read(path));
    for (const track of tracks) {
      channels[track.channel] = (channels[track.channel] ?? 0) + 1;
      track.times.forEach((time, i) => {
        if (time > duration || time === track.times[i + 1]) return;
        nearAll(sampleCurve(track, time, duration), track.values.subarray(i * track.size, (i + 1) * track.size), 0.01);
      });
    }
  }
  assert.deepEqual(channels, { color: 70, alpha: 1462, hitSize: 3, cameraPosition: 20, cameraTarget: 20 });
  assert.throws(() => readCurves(read(found[0]).subarray(0, 60)));
});

test('curves follow the parabola through three keys, and times wrap like the game', () => {
  const head = Buffer.alloc(36);
  [0x68616e30, 1, 1].forEach((word, i) => head.writeUInt32LE(word, i * 4));
  head.writeFloatLE(20, 12);
  head.writeUInt32LE(20, 16);
  head.writeUInt16LE(2, 20);
  head.writeUInt16LE(2, 22);
  head.writeUInt32LE(3, 24);
  const keys = Buffer.from(new Float32Array([0, 0, 9, 9, 10, 1, 9, 9, 20, 4, 9, 9]).buffer);
  const { duration, tracks: [track] } = readCurves(Buffer.concat([head, keys]));
  nearAll(track.tangentsOut, [0, 2, 0]);
  nearAll(track.tangentsIn, [0, 2, 4]);
  near(sampleCurve(track, 15, duration)[0], 2.25);
  near(sampleCurve(track, 99, duration)[0], 4);
  // Both sides of the middle key go by the piece after it (0x2aa340).
  const uneven = createTrack(new Float32Array([0, 10, 30]), new Float32Array([0, 1, 9]), 1);
  nearAll([uneven.tangentsIn[1], uneven.tangentsOut[1], uneven.tangentsIn[2]], [4, 4, 12]);
  const twice = createTrack(new Float32Array([5, 5, 9]), new Float32Array([1, 2, 3]), 1); // two keys at one time
  assert.ok([0, 5, 6, 9].every((time) => Number.isFinite(sampleCurve(twice, time, 9)[0])));
  assert.equal(limitTime(25, 0, 10, 0, 2), 5);
  assert.equal(limitTime(-1, 0, 10), 0);
});
