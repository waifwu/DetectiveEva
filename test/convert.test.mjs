// Run with: node --test test/
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

import { ROOT_BONE, boneMatrix, createPose, readAnimations, samplePose } from '../formats/animation.mjs';
import { readModel } from '../formats/model.mjs';
import { convertModel, dataFolder, listModels } from '../tools/convert.mjs';
import { clipsOfPlace, encodePng, toGlb } from '../tools/glb.mjs';
import { Matrix4, Quaternion, Vector3 } from '../web/vendor/three/three.module.js';
import { GAME } from './files.mjs';

const DATA = dataFolder(GAME);
const near = (a, b, most, what) => assert.ok(Math.abs(a - b) <= most, `${what}: ${a} is not ${b}`);

const ARRAYS = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const WIDTHS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const PATHS = { rotation: 'VEC4', translation: 'VEC3', scale: 'VEC3' };

/** Takes a .glb file apart: its JSON, and a function that gives an accessor's numbers. */
function openGlb(bytes) {
  const word = (at) => bytes.readUInt32LE(at);
  assert.deepEqual([word(0), word(4), word(8)], [0x46546c67, 2, bytes.length]);
  const size = word(12);
  assert.equal(bytes.toString('latin1', 16, 20), 'JSON');
  assert.equal(size % 4, 0);
  const json = JSON.parse(bytes.toString('utf8', 20, 20 + size));
  let binary = Buffer.alloc(0);
  if (20 + size < bytes.length) {
    assert.equal(bytes.toString('latin1', 24 + size, 28 + size), 'BIN\0');
    binary = bytes.subarray(28 + size);
    assert.equal(binary.length, word(20 + size));
    assert.equal(binary.length % 4, 0);
    assert.deepEqual(json.buffers, [{ byteLength: binary.length }]);
  }
  const viewBytes = (number) => {
    const { byteOffset, byteLength } = json.bufferViews[number];
    return binary.subarray(byteOffset, byteOffset + byteLength);
  };
  const values = (number) => {
    const { bufferView, byteOffset, componentType, count, type } = json.accessors[number];
    const Type = ARRAYS[componentType];
    const length = count * WIDTHS[type];
    const part = viewBytes(bufferView).subarray(byteOffset, byteOffset + length * Type.BYTES_PER_ELEMENT);
    return new Type(new Uint8Array(part).buffer);
  };
  return { json, binary, viewBytes, values };
}

function checkViews({ json, binary }) {
  let end = 0;
  for (const { buffer, byteOffset, byteLength } of json.bufferViews ?? []) {
    assert.equal(buffer, 0);
    assert.ok(byteLength > 0 && byteOffset >= end && byteOffset % 4 === 0);
    end = byteOffset + byteLength;
  }
  assert.ok(end <= binary.length && binary.length - end < 4);
}

function checkAccessors({ json, values }) {
  (json.accessors ?? []).forEach((accessor, number) => {
    const { bufferView, byteOffset, componentType, count, type, min, max } = accessor;
    const step = ARRAYS[componentType].BYTES_PER_ELEMENT;
    assert.ok(count >= 1);
    assert.equal(byteOffset % step, 0);
    assert.ok(byteOffset + count * WIDTHS[type] * step <= json.bufferViews[bufferView].byteLength);
    const all = values(number);
    assert.ok(all.every(Number.isFinite), 'a number that is none');
    if (!min) return;
    for (let k = 0; k < WIDTHS[type]; k += 1) {
      const own = all.filter((_, i) => i % WIDTHS[type] === k);
      assert.equal(min[k], own.reduce((a, b) => Math.min(a, b)));
      assert.equal(max[k], own.reduce((a, b) => Math.max(a, b)));
    }
  });
}

/** Gives each node's parent, after checking that the nodes are trees and all in the scene. */
function checkNodes({ json }) {
  const parents = new Map();
  json.nodes.forEach(({ children = [] }, i) => {
    for (const child of children) {
      assert.ok(json.nodes[child] && !parents.has(child), `node ${child}`);
      parents.set(child, i);
    }
  });
  const seen = new Set();
  const visit = (node) => {
    assert.ok(!seen.has(node));
    seen.add(node);
    json.nodes[node].children?.forEach(visit);
  };
  assert.equal(json.scene, 0);
  assert.ok(json.scenes[0].nodes.every((node) => !parents.has(node)));
  json.scenes[0].nodes.forEach(visit);
  assert.equal(seen.size, json.nodes.length);
  assert.deepEqual(json.nodes[json.scenes[0].nodes[0]].scale, [0.01, 0.01, 0.01]);
  for (const { mesh, skin, rotation, translation, scale } of json.nodes) {
    if (rotation) near(Math.hypot(...rotation), 1, 1e-6, 'a turned node');
    assert.ok([...(translation ?? []), ...(scale ?? [])].every(Number.isFinite));
    if (mesh === undefined) continue;
    const skinned = json.meshes[mesh].primitives.every(({ attributes }) => 'JOINTS_0' in attributes);
    assert.equal(skin !== undefined, skinned);
  }
  return parents;
}

function checkSkins({ json, values }, parents) {
  for (const { joints, skeleton, inverseBindMatrices } of json.skins ?? []) {
    assert.equal(new Set(joints).size, joints.length);
    for (const joint of joints) {
      let node = joint;
      while (node !== undefined && node !== skeleton) node = parents.get(node);
      assert.equal(node, skeleton);
    }
    const { type, count } = json.accessors[inverseBindMatrices];
    assert.deepEqual([type, count], ['MAT4', joints.length]);
    assert.ok(values(inverseBindMatrices).every((value, i) => i % 4 < 3 || value === (i % 16 === 15 ? 1 : 0)));
  }
}

function checkVertices({ json, values }, attributes, jointCount) {
  const count = json.accessors[attributes.POSITION].count;
  assert.ok(json.accessors[attributes.POSITION].min);
  for (const [name, number] of Object.entries(attributes)) {
    const accessor = json.accessors[number];
    assert.equal(accessor.count, count, name);
    assert.equal(json.bufferViews[accessor.bufferView].target, 34962, name);
    const kind = [accessor.type, accessor.componentType, accessor.normalized ?? false].join();
    if (name === 'POSITION' || name === 'NORMAL') assert.equal(kind, 'VEC3,5126,false');
    else if (name.startsWith('TEXCOORD_')) assert.equal(kind, 'VEC2,5126,false');
    else if (name === 'COLOR_0') assert.equal(kind, 'VEC4,5123,true');
    else if (name === 'JOINTS_0') assert.equal(kind, 'VEC4,5121,false');
    else assert.deepEqual([name, kind], ['WEIGHTS_0', 'VEC4,5126,false']);
  }
  if (attributes.NORMAL !== undefined) {
    const normals = values(attributes.NORMAL);
    for (let i = 0; i < normals.length; i += 3) near(Math.hypot(...normals.subarray(i, i + 3)), 1, 1e-3, 'normal');
  }
  if (attributes.JOINTS_0 === undefined) return;
  const joints = values(attributes.JOINTS_0);
  const weights = values(attributes.WEIGHTS_0);
  for (let i = 0; i < weights.length; i += 4) {
    near(weights.subarray(i, i + 4).reduce((sum, weight) => sum + weight), 1, 1e-6, 'weights');
  }
  assert.ok(weights.every((weight) => weight >= 0));
  assert.ok(joints.every((joint, i) => (weights[i] ? joint < jointCount : joint === 0)));
}

/** Gives the number of triangles in all meshes. */
function checkMeshes(file) {
  const { json, values } = file;
  let triangles = 0;
  const checked = new Set();
  (json.meshes ?? []).forEach(({ primitives }, mesh) => {
    const { skin } = json.nodes.find((node) => node.mesh === mesh);
    for (const { attributes, indices, material } of primitives) {
      if (!checked.has(attributes.POSITION)) checkVertices(file, attributes, json.skins?.[skin]?.joints.length);
      checked.add(attributes.POSITION);
      const { count, type, componentType, bufferView } = json.accessors[indices];
      assert.equal(type, 'SCALAR');
      assert.equal(json.bufferViews[bufferView].target, 34963);
      assert.equal(count % 3, 0);
      const most = Math.min(json.accessors[attributes.POSITION].count, componentType === 5123 ? 0xffff : Infinity);
      assert.ok(values(indices).every((index) => index < most));
      assert.ok(json.materials[material]);
      triangles += count / 3;
    }
  });
  return triangles;
}

function checkPictures({ json, viewBytes }) {
  for (const { mimeType, bufferView } of json.images ?? []) {
    const png = viewBytes(bufferView);
    assert.equal(mimeType, 'image/png');
    assert.equal(png.toString('latin1', 1, 4), 'PNG');
    assert.equal(png.toString('latin1', png.length - 8, png.length - 4), 'IEND');
  }
  for (const { sampler, source } of json.textures ?? []) assert.ok(json.samplers[sampler] && json.images[source]);
  for (const { pbrMetallicRoughness, alphaMode, alphaCutoff, extensions } of json.materials ?? []) {
    const { baseColorFactor, baseColorTexture } = pbrMetallicRoughness;
    assert.ok(baseColorFactor.length === 4 && baseColorFactor.every((value) => value >= 0 && value <= 1));
    if (baseColorTexture) assert.ok(json.textures[baseColorTexture.index]);
    assert.ok([undefined, 'MASK', 'BLEND'].includes(alphaMode));
    assert.equal(alphaCutoff, alphaMode === 'MASK' ? 0.703 : undefined);
    assert.deepEqual(extensions, { KHR_materials_unlit: {} });
  }
  assert.deepEqual(json.extensionsUsed, json.materials && ['KHR_materials_unlit']);
}

/** Gives the clips' lengths in frames, by name. */
function checkAnimations({ json, values }) {
  const lengths = new Map();
  const cache = new Map();
  const once = (number) => {
    if (!cache.has(number)) cache.set(number, values(number));
    return cache.get(number);
  };
  for (const { name, channels, samplers } of json.animations ?? []) {
    assert.ok(!lengths.has(name), `two clips are called ${name}`);
    assert.equal(channels.length, samplers.length);
    const targets = new Set();
    for (const { sampler, target: { node, path } } of channels) {
      assert.ok(json.nodes[node] && !targets.has(`${node} ${path}`));
      targets.add(`${node} ${path}`);
      const { input, output, ...others } = samplers[sampler];
      assert.deepEqual(others, {});
      const times = once(input);
      assert.deepEqual([json.accessors[input].type, json.accessors[output].type], ['SCALAR', PATHS[path]]);
      assert.equal(json.accessors[output].count, times.length);
      assert.ok(json.accessors[input].max && times[0] >= 0);
      assert.ok(times.every((time, i) => i === 0 || time > times[i - 1]), `${name}: times do not rise`);
      lengths.set(name, Math.max(lengths.get(name) ?? 0, Math.round(times.at(-1) * 60)));
      if (path !== 'rotation') continue;
      const rotations = once(output);
      for (let i = 0; i < rotations.length; i += 4) {
        near(Math.hypot(rotations[i], rotations[i + 1], rotations[i + 2], rotations[i + 3]), 1, 1e-6, name);
      }
    }
  }
  return lengths;
}

/** Everything that glTF 2.0 asks of such a file. */
function checkGlb(bytes) {
  const file = openGlb(bytes);
  assert.equal(file.json.asset.version, '2.0');
  for (const list of Object.values(file.json)) if (Array.isArray(list)) assert.ok(list.length);
  checkViews(file);
  checkAccessors(file);
  checkSkins(file, checkNodes(file));
  checkPictures(file);
  return { ...file, triangles: checkMeshes(file), lengths: checkAnimations(file) };
}

const modelFile = (name) => {
  const [kind, n] = name.split('/');
  return join(DATA, kind, n, kind === 'map' ? '' : 'mod', `${n}.rp2`);
};

const trianglesOf = ({ clumps, worlds }) => [...clumps, ...worlds]
  .flatMap(({ geometries, sectors }) => geometries ?? sectors)
  .reduce((sum, { indices }) => sum + indices.length / 3, 0);

// Skins, links between parts, scaled clips, rigid parts, effects, no mesh at all, every kind of place, windows
// with and without pictures of their own.
const SAMPLE = [
  'chr/001', 'chr/006', 'chr/099', 'chr/107', 'chr/202', 'chr/305', 'chr/409', 'chr/440', 'chr/448', 'chr/450', 'chr/501',
  'chr/506', 'map/001', 'map/003', 'map/005', 'map/008', 'map/013', 'win/001', 'win/005', 'win/008', 'win/055',
];

const converted = new Map();
function convert(name) {
  if (!converted.has(name)) {
    const result = convertModel(DATA, name);
    converted.set(name, { ...result, ...checkGlb(result.bytes) });
  }
  return converted.get(name);
}

test('there are 149 characters, 13 places and 60 windows', () => {
  const kinds = {};
  for (const name of listModels(DATA)) kinds[name.slice(0, 3)] = (kinds[name.slice(0, 3)] ?? 0) + 1;
  assert.deepEqual(kinds, { chr: 149, map: 13, win: 60 });
});

test('files are correct glTF, with all triangles and clips', () => {
  for (const name of SAMPLE) {
    const { triangles, lengths, counts, leftOut } = convert(name);
    assert.equal(triangles, trianglesOf(readModel(readFileSync(modelFile(name)))), name);
    const [kind, n] = name.split('/');
    if (kind === 'map') continue;
    const folder = join(DATA, kind, n);
    const files = readdirSync(folder, { recursive: true })
      .filter((file) => file.endsWith('.rp2') && !file.startsWith('mod'));
    let clips = 0;
    for (const file of files) {
      const animations = readAnimations(readFileSync(join(folder, file)));
      const [set, number] = file.slice(0, -4).split('/');
      const clip = number ? `${set}_${number.slice(4)}` : set;
      if (leftOut.includes(clip)) continue;
      clips += animations.length;
      assert.equal(lengths.get(clip), Math.round(animations[0].duration * 60), `${name} ${clip}`);
    }
    assert.equal(counts.clips, clips, name);
  }
  assert.deepEqual(convert('chr/448').leftOut, ['a01_002']);
});

/** The world matrices of a file's nodes in the middle of a clip, worked out as a viewer does. */
function poseGlb({ json, values }, clip, time) {
  const still = { translation: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] };
  const moved = new Map(json.nodes.map((node, i) => [i, { ...still, ...node }]));
  const { channels, samplers } = json.animations.find(({ name }) => name === clip);
  for (const { sampler, target: { node, path } } of channels) {
    const times = values(samplers[sampler].input);
    const keys = values(samplers[sampler].output);
    const size = WIDTHS[PATHS[path]];
    const next = Math.max(1, times.findIndex((one) => one > time));
    const u = (time - times[next - 1]) / (times[next] - times[next - 1]);
    const [a, b] = [next - 1, next].map((key) => [...keys.subarray(key * size, key * size + size)]);
    moved.get(node)[path] = size === 4
      ? new Quaternion(...a).slerp(new Quaternion(...b), u).toArray()
      : a.map((value, k) => value + (b[k] - value) * u);
  }
  const worlds = new Map();
  const visit = (number, parent) => {
    const { translation, rotation, scale, children = [] } = moved.get(number);
    const own = new Matrix4().compose(new Vector3(...translation), new Quaternion(...rotation), new Vector3(...scale));
    worlds.set(number, own.premultiply(parent));
    for (const child of children) visit(child, own);
  };
  for (const node of json.scenes[0].nodes) visit(node, new Matrix4());
  return worlds;
}

/** Some vertices of every mesh, by the mesh's name, where a viewer shows them. */
function verticesOfGlb(file, clip, time) {
  const { json, values } = file;
  const worlds = poseGlb(file, clip, time);
  const places = new Map();
  json.nodes.forEach(({ mesh, skin }, node) => {
    if (mesh === undefined) return;
    const { POSITION, JOINTS_0, WEIGHTS_0 } = json.meshes[mesh].primitives[0].attributes;
    const positions = values(POSITION);
    const bones = skin === undefined ? [worlds.get(node)] : json.skins[skin].joints.map((joint, i) => (
      worlds.get(joint).clone().multiply(new Matrix4().fromArray(values(json.skins[skin].inverseBindMatrices), i * 16))));
    const weights = skin === undefined ? null : [values(JOINTS_0), values(WEIGHTS_0)];
    places.set(json.meshes[mesh].name, spread(positions, bones, weights));
  });
  return places;
}

/** Every 50th vertex, moved by its bones. The weights in the game's files add up to 1 give or take 0.001. */
function spread(positions, bones, skin) {
  const places = [];
  for (let vertex = 0; vertex < positions.length / 3; vertex += 50) {
    const place = new Vector3();
    let sum = 0;
    for (let k = 0; k < (skin ? 4 : 1); k += 1) {
      const weight = skin ? skin[1][vertex * 4 + k] : 1;
      const bone = bones[skin ? skin[0][vertex * 4 + k] : 0];
      if (weight) place.addScaledVector(new Vector3().fromArray(positions, vertex * 3).applyMatrix4(bone), weight);
      sum += weight;
    }
    places.push(place.divideScalar(sum));
  }
  return places;
}

/** The same vertices from the game's files, in metres. `links` says which bone of the first part holds another one. */
function verticesOfGame(name, clipFile, time, links = {}) {
  const { clumps } = readModel(readFileSync(modelFile(name)));
  const animations = readAnimations(readFileSync(join(DATA, clipFile)));
  const places = new Map();
  let first = null;
  for (const clump of clumps) {
    const animation = animations.find((one) => one.name === clump.name);
    const pose = samplePose(animation, time, createPose(clump.bones.length, animation.tracks[0].scales !== null));
    const root = clump.bones.findIndex(({ id }) => id === ROOT_BONE);
    if (root >= 0) pose.scales?.fill(1, root * 3, root * 3 + 3); // the game never uses it (0x2889e0)
    // Between keys the game lets most rotations get up to 0.0003 shorter than 1. Viewers do not.
    for (let i = 0; i < pose.rotations.length; i += 4) {
      new Quaternion().fromArray(pose.rotations, i).normalize().toArray(pose.rotations, i);
    }
    const worlds = [];
    clump.frames.forEach(({ matrix, bone, parent }) => {
      const number = clump.bones.findIndex(({ id }) => id === bone);
      const [a, b, c, d, e, f, g, h, i, x, y, z] = matrix;
      const own = new Matrix4().set(a, d, g, x, b, e, h, y, c, f, i, z, 0, 0, 0, 1);
      if (number >= 0) own.fromArray(boneMatrix(pose, number)); // a pose replaces the frame's own matrix
      const holder = parent < 0 ? first?.get(links[clump.name]) : worlds[parent];
      worlds.push(holder ? own.premultiply(holder) : own);
    });
    const byBone = new Map(clump.frames.map(({ bone }, i) => [bone, worlds[i]]));
    first ??= byBone;
    clump.atomics.forEach(({ frame, geometry }, i) => {
      const { positions, skin } = clump.geometries[geometry];
      const bones = skin
        ? clump.bones.map(({ id }, k) => byBone.get(id).clone().multiply(new Matrix4().fromArray(skin.inverseBind, k * 16)))
        : [worlds[frame]];
      const all = spread(positions, bones, skin && [skin.indices, skin.weights]);
      places.set(`${clump.name}_mesh${i}`, all.map((place) => place.multiplyScalar(0.01)));
    });
  }
  return places;
}

test('vertices are where the game puts them', () => {
  const cases = [
    ['chr/001', 'a01_010', 'chr/001/a01/001_010.rp2', 0.31],
    ['chr/006', 'a01_001', 'chr/006/a01/006_001.rp2', 1.03],
    ['chr/107', 'a01_002', 'chr/107/a01/107_002.rp2', 0.77, { RootBoxW: 1096, RootBoxH: 1001, RootBoxL: 1001 }],
    ['chr/202', 'a01_001', 'chr/202/a01/202_001.rp2', 1.5],
    ['chr/440', 'a01_002', 'chr/440/a01/440_002.rp2', 0.3],
    ['win/008', 'a01_001', 'win/008/a01/008_001.rp2', 0.11],
  ];
  for (const [name, clip, file, time, links] of cases) {
    const shown = verticesOfGlb(convert(name), clip, time);
    const wanted = verticesOfGame(name, file, time, links);
    assert.deepEqual([...shown.keys()].sort(), [...wanted.keys()].sort(), name);
    for (const [mesh, places] of wanted) {
      places.forEach((place, i) => near(shown.get(mesh)[i].distanceTo(place), 0, 3e-5, `${name} ${mesh} ${i}`));
    }
  }
});

test('clips keep the way that the root bone goes', () => {
  const { json, values } = convert('chr/001');
  const { channels, samplers } = json.animations.find(({ name }) => name === 'a01_010');
  const root = json.nodes.findIndex(({ name }) => name === 'RootBox_900');
  const { sampler } = channels.find(({ target }) => target.node === root && target.path === 'translation');
  const way = values(samplers[sampler].output);
  assert.ok(Math.hypot(...way.subarray(-3)) > 1);
});

test('places are one mesh with moving parts', () => {
  const { json, lengths } = convert('map/001');
  assert.deepEqual([...lengths], [['loop', 14400], ['Dummy04', 100]]); // that one repeats only a piece
  const world = json.nodes.find(({ name }) => name === 'F01');
  assert.ok('COLOR_0' in json.meshes[world.mesh].primitives[0].attributes);
  assert.deepEqual([...convert('map/003').lengths.keys()], ['loop', 'door-R01', 'door-R02']);
  assert.equal(convert('map/008').json.animations, undefined);
});

test('what glTF has no place for is in the extras', () => {
  const extrasOf = (name, list) => convert(name).json[list].map(({ extras }) => extras).filter(Boolean);
  const [{ toon }] = extrasOf('chr/001', 'materials');
  assert.ok(toon.paint && toon.ink && toon.paintPicture);
  assert.ok(toon.inkThickness > 0 && toon.inkColor.length === 4);
  const effects = extrasOf('chr/450', 'materials');
  assert.ok(effects.some(({ movingTexture }) => movingTexture?.times.length === movingTexture?.keys.length));
  assert.ok(extrasOf('map/005', 'nodes').some(({ billboard }) => billboard === 'xyz'));
  assert.ok(extrasOf('map/005', 'materials').some(({ blend }) => blend === 'add'));
  assert.ok(extrasOf('win/055', 'nodes').some(({ fog }) => fog === 0));
  assert.deepEqual(extrasOf('chr/409', 'nodes').map(({ particle }) => particle).filter(Boolean), [6]);
  assert.ok(convert('win/008').json.animations[0].extras.curves.some(({ channel }) => channel === 'alpha'));
});

test('windows and toon models are drawn from both sides, others are not', () => {
  const sides = (name) => new Set(convert(name).json.materials.map(({ doubleSided }) => doubleSided ?? false));
  assert.deepEqual([...sides('chr/001')], [true]);
  assert.deepEqual([...sides('win/008')], [true]);
  assert.deepEqual([...sides('map/003')], [false]);
});

test('windows get their pictures from win/tex', () => {
  const { json, viewBytes } = convert('win/008');
  const file = readFileSync(join(DATA, 'win', 'tex', `${json.images[0].name}.png`));
  assert.ok(file.equals(viewBytes(json.images[0].bufferView)));
});

test('pictures are packed row by row, with alpha only where it counts', () => {
  const rgba = Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
  const rowsOf = (png) => [...inflateSync(png.subarray(41, png.length - 16))];
  const whole = encodePng({ width: 2, height: 2, rgba });
  assert.deepEqual([whole.readUInt32BE(16), whole.readUInt32BE(20), whole[25]], [2, 2, 6]);
  assert.deepEqual(rowsOf(whole), [0, 1, 2, 3, 4, 5, 6, 7, 8, 0, 9, 10, 11, 12, 13, 14, 15, 16]);
  assert.deepEqual(rowsOf(encodePng({ width: 2, height: 2, rgba }, true)), [0, 1, 2, 3, 5, 6, 7, 0, 9, 10, 11, 13, 14, 15]);
});

const note = (...values) => [{ name: '3dsmax User Properties', type: 'string', values }];
const frame = (bone, parent, userData = []) => ({
  parent, bone, userData, matrix: Float32Array.from([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]),
});

/** A model of one bone, without a mesh. */
const tiny = (...notes) => ({
  textures: [],
  worlds: [],
  uvAnimations: null,
  clumps: [{
    name: 'Part',
    frames: [frame(null, -1), frame(7, 0, note(...notes))],
    bones: [{ id: 7 }],
    geometries: [],
    atomics: [],
  }],
});

const animation = (times, x) => ({
  name: 'Part',
  duration: times.at(-1),
  tracks: [{
    times: Float32Array.from(times),
    rotations: Float32Array.from(times.flatMap((_, i) => [0, 0, 0, i % 2 ? -2 : 2])),
    positions: Float32Array.from(x.flatMap((value) => [value, 0, 0])),
    scales: null,
  }],
});

test('keys at the same time become one, and rotations unit ones of one sign', () => {
  const clips = [{ name: 'a', animations: [animation([0, 0.5, 0.5, 1], [0, 1, 2, 3])] }];
  const { json, values } = checkGlb(toGlb({ name: 'x', model: tiny(), clips }).bytes);
  const { samplers } = json.animations[0];
  assert.deepEqual([...values(samplers[0].input)], [0, 1]);
  assert.deepEqual(Array.from(values(samplers[0].output), Math.abs), [0, 0, 0, 1, 0, 0, 0, 1]);
  assert.ok(values(samplers[0].output)[7] > 0);
  assert.deepEqual([...values(samplers[1].input)], [0, 0.5, 1]);
  assert.deepEqual([...values(samplers[1].output)], [0, 0, 0, 2, 0, 0, 3, 0, 0]);
  const broken = [{ name: 'a', animations: [animation([0, 1], [0, NaN])] }];
  assert.throws(() => toGlb({ name: 'x', model: tiny(), clips: broken }), /not a number/);
});

test('parts of places can stand still or repeat a piece', () => {
  const moves = [animation([0, 1, 2], [0, 10, 0])];
  assert.deepEqual(clipsOfPlace(tiny(), moves).map(({ name }) => name), ['loop']);
  assert.deepEqual(clipsOfPlace(tiny('animhalt=1'), moves).map(({ name }) => name), ['Part']);
  const [{ name, animations: [piece] }] = clipsOfPlace(tiny('animstart=30', 'animend=90'), moves);
  assert.deepEqual([name, piece.duration, [...piece.tracks[0].times]], ['Part', 1, [0, 0.5, 1]]);
  assert.deepEqual([...piece.tracks[0].positions], [5, 0, 0, 10, 0, 0, 5, 0, 0]);
});

const PROGRAM = fileURLToPath(new URL('../tools/convert.mjs', import.meta.url));

function run(...args) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [PROGRAM, ...args], { encoding: 'utf8' });
  return { status, text: stdout + stderr };
}

test('the program', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'convert-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const out = join(folder, 'new', 'out');
  const game = ['--game', GAME];

  await t.test('writes the files it was asked for, and nothing else', () => {
    const { status, text } = run('chr/305', 'win/051', 'map/008', 'chr/448', '--out', out, ...game);
    assert.equal(status, 0, text);
    assert.match(text, /4 models, \d+ clips, \d+ textures/);
    assert.match(text, /Left out: 1 clip [^]*chr\/448 a01_002/);
    const files = readdirSync(out, { recursive: true }).filter((name) => name.includes('.')).sort();
    assert.deepEqual(files, ['chr/305.glb', 'chr/448.glb', 'map/008.glb', 'win/051.glb']);
    assert.ok(readFileSync(join(out, 'chr/448.glb')).equals(convert('chr/448').bytes));
    assert.deepEqual(readdirSync(folder), ['new']);
  });

  await t.test('lists and explains', () => {
    const list = run('--list', 'win', ...game);
    assert.equal(list.status, 0);
    assert.match(list.text, /win: 60 windows[^]*win\/060/);
    assert.doesNotMatch(list.text, /chr/);
    assert.match(run('--help').text, /--out FOLDER/);
  });

  await t.test('refuses what it does not know', () => {
    for (const args of [['chr/998'], ['--nonsense'], ['--game', folder]]) {
      const { status, text } = run(...args, ...(args[0] === '--game' ? [] : game));
      assert.equal(status, 1);
      assert.doesNotMatch(text, /\n\s+at /);
    }
  });

  await t.test('never writes into the game folder', () => {
    const link = join(folder, 'link');
    symlinkSync(GAME, link);
    mkdirSync(join(folder, 'mixed'));
    symlinkSync(join(GAME, 'data'), join(folder, 'mixed', 'win'));
    for (const place of [join(GAME, 'converted'), GAME, join(link, 'converted'), join(folder, 'mixed')]) {
      const { status, text } = run('win/051', '--out', place, ...game);
      assert.equal(status, 1, place);
      assert.match(text, /must not go into the game folder/);
    }
    assert.ok(!existsSync(join(GAME, 'converted')));
  });

  await t.test('goes on after a damaged file and gives exit code 1', () => {
    const data = join(folder, 'game', 'data', 'DATA01', 'd');
    for (const n of ['305', '306']) {
      const bytes = readFileSync(modelFile(`chr/${n}`));
      mkdirSync(join(data, 'chr', n, 'mod'), { recursive: true });
      writeFileSync(join(data, 'chr', n, 'mod', `${n}.rp2`), n === '305' ? bytes.subarray(0, bytes.length >> 1) : bytes);
    }
    const { status, text } = run('--game', join(folder, 'game'), '--out', join(folder, 'some'));
    assert.equal(status, 1);
    assert.match(text, /chr\/305 {2}failed: damaged file/);
    assert.match(text, /1 model,[^]*Failed: chr\/305/);
    assert.deepEqual(readdirSync(join(folder, 'some', 'chr')), ['306.glb']);
  });

  await t.test('leaves no half file behind when it can not write a model', () => {
    const place = join(folder, 'taken');
    mkdirSync(join(place, 'win', '051.glb', 'something'), { recursive: true }); // so nothing can take its name
    const { status, text } = run('win/051', '--out', place, ...game);
    assert.equal(status, 1);
    assert.match(text, /win\/051 {2}failed: /);
    assert.deepEqual(readdirSync(join(place, 'win')), ['051.glb']);
  });
});
