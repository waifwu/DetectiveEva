// Run with: node --test test/
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { Reader } from '../formats/chunks.mjs';
import { GEOMETRY, buildTriangles } from '../formats/mesh.mjs';
import { notesOf, readModel } from '../formats/model.mjs';
import { readTextures } from '../formats/texture.mjs';
import { readInks, readPaints } from '../formats/toon.mjs';
import { GAME } from './files.mjs';

const DATA = join(GAME, 'data', 'DATA01', 'd');

const read = (path) => readFileSync(join(DATA, path));

/** Files like `chr/001/mod/001.rp2`: those in `inner` of every numbered folder. */
function listFiles(folder, inner, ending) {
  return readdirSync(join(DATA, folder)).sort().flatMap((number) => {
    const place = join(folder, number, inner);
    if (!existsSync(join(DATA, place))) return [];
    return readdirSync(join(DATA, place)).filter((name) => name.endsWith(ending)).map((name) => join(place, name));
  });
}

const FILES = [...listFiles('chr', 'mod', '.rp2'), ...listFiles('map', '', '.rp2'), ...listFiles('win', 'mod', '.rp2')];
const MODELS = FILES.map((path) => ({ path, model: readModel(read(path)) }));

const GEOMETRIES = MODELS.flatMap(({ path, model }) => model.clumps.flatMap((clump, c) => (
  clump.geometries.map((geometry, g) => ({ at: `${path} ${c} ${g}`, path, model, clump, geometry })))));
const SECTORS = MODELS.flatMap(({ path, model }) => model.worlds.flatMap((world) => (
  world.sectors.map((geometry, s) => ({ at: `${path} sector ${s}`, path, model, geometry })))));
const MESHES = [...GEOMETRIES, ...SECTORS];

const corner = ({ positions }, vertex) => positions.subarray(vertex * 3, vertex * 3 + 3);

/** The direction a triangle faces, as long as twice its area. */
function facing(mesh, t) {
  const [a, b, c] = [0, 1, 2].map((k) => corner(mesh, mesh.indices[t + k]));
  const u = [0, 1, 2].map((k) => b[k] - a[k]);
  const v = [0, 1, 2].map((k) => c[k] - a[k]);
  return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
}

test('every model decodes', () => {
  assert.equal(FILES.length, 222);
  assert.equal(GEOMETRIES.length, 1330);
  assert.equal(SECTORS.length, 348);
  assert.equal(MODELS.filter(({ model }) => model.uvAnimations).length, 33);
  for (const { path, model } of MODELS) assert.ok(model.clumps.length + model.worlds.length, path);
});

test('a model does not hold on to the whole file that it was read from', () => {
  const buffersIn = (value, found = new Set()) => {
    if (ArrayBuffer.isView(value)) found.add(value.buffer);
    else if (value && typeof value === 'object') for (const part of Object.values(value)) buffersIn(part, found);
    return found;
  };
  for (const path of FILES.filter((_, i) => MODELS[i].model.uvAnimations)) {
    const file = read(path);
    assert.ok(!buffersIn(readModel(file)).has(file.buffer), path);
  }
});

test('all numbers are numbers and all lists fit together', () => {
  for (const { at, geometry } of MESHES) {
    const { positions, normals, uvs, colors, indices, groups, materials } = geometry;
    const count = positions.length / 3;
    for (const list of [positions, normals ?? [], ...uvs]) assert.ok(list.every(Number.isFinite), at);
    if (normals) assert.equal(normals.length, count * 3, at);
    if (colors) assert.equal(colors.length, count * 4, at);
    for (const uv of uvs) assert.equal(uv.length, count * 2, at);
    assert.ok(indices.every((vertex) => vertex < count), at);
    assert.equal(groups.reduce((sum, group) => sum + group.count, 0), indices.length, at);
    for (const { material } of groups) assert.ok(materials[material], at);
  }
});

test('every vertex lies in the stored sphere or box', () => {
  for (const { at, geometry } of GEOMETRIES) {
    const [x, y, z, radius] = geometry.sphere;
    for (let i = 0; i < geometry.positions.length / 3; i += 1) {
      const [px, py, pz] = corner(geometry, i);
      assert.ok(Math.hypot(px - x, py - y, pz - z) <= radius * 1.001 + 0.001, at);
    }
  }
  for (const { at, geometry } of SECTORS) {
    const { positions, box } = geometry;
    assert.ok(positions.every((value, i) => value >= box[i % 3] - 0.01 && value <= box[3 + (i % 3)] + 0.01), at);
  }
});

test('there are as many triangles as the header says', () => {
  // In these three, eight triangles have two equal corners, and so no area.
  const short = ['chr/450/mod/450.rp2 0 0', 'chr/450/mod/450.rp2 0 1', 'chr/450/mod/450.rp2 0 3'];
  for (const { at, geometry } of MESHES) {
    assert.equal(geometry.indices.length / 3, geometry.triangleCount - (short.includes(at) ? 8 : 0), at);
  }
});

test('triangles face the way their normals point', () => {
  let agree = 0;
  let against = 0;
  for (const { geometry } of MESHES) {
    if (!geometry.normals) continue;
    for (let t = 0; t < geometry.indices.length; t += 3) {
      const face = facing(geometry, t);
      let sum = 0;
      for (let k = 0; k < 9; k += 1) sum += face[k % 3] * geometry.normals[geometry.indices[t + Math.floor(k / 3)] * 3 + (k % 3)];
      if (sum > 0) agree += 1;
      if (sum < 0) against += 1;
    }
  }
  assert.ok(against < agree * 0.01, `${against} against, ${agree} agree`);
});

test('neighbours are wound the same way', () => {
  let shared = 0;
  let clashes = 0;
  for (const { geometry } of MESHES) {
    const numbers = new Map();
    const welded = [];
    for (let i = 0; i < geometry.positions.length / 3; i += 1) {
      const key = corner(geometry, i).join();
      if (!numbers.has(key)) numbers.set(key, numbers.size);
      welded.push(numbers.get(key));
    }
    const edges = new Map();
    for (let i = 0; i < geometry.indices.length; i += 1) {
      const from = welded[geometry.indices[i]];
      const to = welded[geometry.indices[i % 3 === 2 ? i - 2 : i + 1]];
      if (from === to) continue;
      const key = Math.min(from, to) * 0x10000 + Math.max(from, to);
      const edge = edges.get(key) ?? [0, 0];
      edge[from < to ? 0 : 1] += 1;
      edges.set(key, edge);
    }
    for (const [there, back] of edges.values()) {
      if (there + back !== 2) continue;
      shared += 1;
      if (there !== 1) clashes += 1;
    }
  }
  assert.ok(shared > 300000);
  assert.ok(clashes < shared * 0.001, `${clashes} of ${shared}`);
});

test('skins point at bones that exist, with weights that add up to 1', () => {
  let skins = 0;
  for (const { at, clump, geometry } of GEOMETRIES) {
    if (!geometry.skin) continue;
    skins += 1;
    const { indices, weights, inverseBind } = geometry.skin;
    assert.equal(inverseBind.length, clump.bones.length * 16, at);
    assert.equal(weights.length, (geometry.positions.length / 3) * 4, at);
    for (let i = 0; i < weights.length; i += 4) {
      const sum = weights[i] + weights[i + 1] + weights[i + 2] + weights[i + 3];
      assert.ok(Math.abs(sum - 1) < 0.001, at);
    }
    assert.ok(indices.every((bone, i) => !weights[i] || bone < clump.bones.length), at);
  }
  assert.equal(skins, 83);
});

/** Both as right, up, at and position. */
function multiply(a, b) {
  return Array.from({ length: 12 }, (_, i) => {
    const row = Math.floor(i / 3) * 3;
    const k = i % 3;
    return a[row] * b[k] + a[row + 1] * b[3 + k] + a[row + 2] * b[6 + k] + (row === 9 ? b[9 + k] : 0);
  });
}

test('bones are frames of the same clump', () => {
  for (const { path, model } of MODELS) {
    for (const { frames, bones } of model.clumps) {
      const ids = frames.map(({ bone }) => bone).filter((id) => id !== null);
      assert.equal(new Set(ids).size, ids.length, path);
      bones.forEach(({ id, index }, i) => {
        assert.equal(index, i, path);
        assert.ok(ids.includes(id), path);
      });
      for (const { parent, matrix } of frames) {
        assert.ok(parent < frames.length, path);
        assert.ok(matrix.every(Number.isFinite), path);
      }
    }
  }
});

test('in most files the frames stand in the pose that the skin was made for', () => {
  const agrees = ({ clump, geometry }) => {
    const { frames, bones, geometries, atomics } = clump;
    const world = [];
    frames.forEach(({ parent, matrix }, i) => { world[i] = parent < 0 ? [...matrix] : multiply(matrix, world[parent]); });
    const place = world[atomics.find((atomic) => geometries[atomic.geometry] === geometry).frame];
    const { indices, weights, inverseBind } = geometry.skin;
    const used = new Set(indices.filter((_, i) => weights[i]));
    return [...used].every((bone) => {
      const inverse = inverseBind.subarray(bone * 16, bone * 16 + 16).filter((_, i) => i % 4 < 3);
      const there = multiply(inverse, world[frames.findIndex((frame) => frame.bone === bones[bone].id)]);
      return there.every((value, i) => Math.abs(value - place[i]) < 0.05);
    });
  };
  const skinned = GEOMETRIES.filter(({ geometry }) => geometry.skin);
  assert.equal(skinned.filter(agrees).length, 64);
});

test('textures', () => {
  const textures = MODELS.flatMap(({ model }) => model.textures);
  const kinds = { none: 0, mask: 0, blend: 0 };
  for (const { name, width, height, rgba, alpha, filter, wrapU } of textures) {
    assert.equal(rgba.length, width * height * 4, name);
    assert.ok(['linear', 'linearMipLinear'].includes(filter), name);
    assert.ok(['repeat', 'clamp'].includes(wrapU), name);
    kinds[alpha] += 1;
  }
  assert.equal(textures.length, 565);
  assert.deepEqual(kinds, { none: 364, mask: 27, blend: 174 });
  for (const { at, path, model, geometry } of MESHES) {
    if (path === 'win/001/mod/001.rp2') continue; // has none, and shows win/tex/001.png
    for (const { texture } of geometry.materials) {
      if (texture) assert.ok(model.textures.some(({ name }) => name === texture), `${at} ${texture}`);
    }
  }
});

test('the one-pixel textures of windows stand for pictures in win/tex', () => {
  const small = MODELS.filter(({ path }) => path.startsWith('win')).flatMap(({ model }) => model.textures)
    .filter(({ width }) => width === 1);
  assert.equal(small.length, 70);
  for (const { name } of small) assert.ok(existsSync(join(DATA, 'win', 'tex', `${name}.png`)), name);
});

test('outlines and shading bands', () => {
  const inkFiles = listFiles('chr', 'mod', '.ink');
  const paintFiles = listFiles('chr', 'mod', '.pnt');
  assert.equal(inkFiles.length, 50);
  assert.equal(paintFiles.length, 50);
  for (const path of inkFiles) {
    for (const { name, thickness, color } of readInks(read(path))) {
      assert.ok(name && thickness >= 0 && thickness < 100, path);
      assert.equal(color.length, 4);
    }
  }
  for (const path of paintFiles) {
    for (const { name, texture, filter, wrapU } of readPaints(read(path))) {
      assert.ok(name, path);
      if (!texture) continue;
      assert.deepEqual([filter, wrapU], ['nearest', 'clamp'], path);
      assert.ok(existsSync(join(DATA, path.slice(0, -4), `${texture}.png`)), `${path} ${texture}`);
    }
  }
});

test('the toon data describes the same mesh', () => {
  const sortedTriangles = (indices) => {
    const all = [];
    for (let t = 0; t < indices.length; t += 3) {
      const corners = [...indices.subarray(t, t + 3)];
      const first = corners.indexOf(Math.min(...corners));
      all.push([...corners.slice(first), ...corners.slice(0, first)].join());
    }
    return all.sort();
  };
  let count = 0;
  for (const { at, geometry } of GEOMETRIES) {
    const { toon, indices, positions, materials } = geometry;
    if (!toon) continue;
    count += 1;
    assert.deepEqual(sortedTriangles(toon.triangles), sortedTriangles(indices), at);
    assert.equal(toon.thickness.length, positions.length / 3, at);
    assert.ok(toon.edgeInks.every((ink) => ink < toon.inks.length), at);
    for (const material of materials) assert.ok(!material.toon || toon.inks[material.toon.ink], at);
  }
  assert.equal(count, 97);
});

test('notes from the modelling tool', () => {
  const notes = [{ name: '3dsmax User Properties', type: 'string', values: ['tag=100', 'Mass = 3', 'tag=5', 'fontcenter'] }];
  assert.deepEqual(notesOf(notes), { tag: '100', 'Mass ': ' 3' });
  assert.deepEqual(notesOf([]), {});
  const found = {};
  for (const { model } of MODELS) {
    for (const { frames } of model.clumps) {
      for (const { userData } of frames) for (const key of Object.keys(notesOf(userData))) found[key] = (found[key] ?? 0) + 1;
    }
  }
  assert.ok(found.tag > 1500);
  assert.ok(found.transparent > 1000);
  assert.ok(found.billboard > 40);
  assert.equal(found.clumplink, 7);
});

test('strips turn every other triangle round and drop the joins', () => {
  const { indices, groups } = buildTriangles([
    { strip: true, material: 0, indices: [0, 1, 2, 3, 3, 4, 4, 5, 6] },
    { strip: false, material: 2, indices: [0, 1, 2] },
  ], 7);
  assert.deepEqual([...indices], [0, 1, 2, 2, 1, 3, 4, 5, 6, 0, 1, 2]);
  assert.deepEqual(groups, [{ start: 0, count: 9, material: 0 }, { start: 9, count: 3, material: 2 }]);
  assert.throws(() => buildTriangles([{ strip: true, material: 0, indices: [0, 1, 7] }], 7), /no such vertex/);
});

const VERSION = 0x1c020055;

const words = (...values) => new Uint8Array(Uint32Array.from(values).buffer);
const chunk = (type, ...parts) => {
  const body = Buffer.concat(parts);
  return Buffer.concat([words(type, body.length, VERSION), body]);
};
const string = (text) => chunk(2, Buffer.from(text.padEnd(4 * Math.ceil((text.length + 1) / 4), '\0')));

/** A dictionary with one texture. `upload` is the size its packets state, if it has packets. */
function dictionary({ width, height, format, paletteFormat = 0, pixels, palette = [], upload = null }) {
  const packet = (size) => (upload ? words(0, 0, 0, 0, 0, 0, 0, 0, ...size, 0x52, 0, 0, 0, 0, 0, 0, 0, 0, 0) : Buffer.alloc(0));
  const pixelPart = Buffer.concat([packet(upload), Uint8Array.from(pixels)]);
  const palettePart = palette.length ? Buffer.concat([packet([16, 16]), Uint8Array.from(palette)]) : Buffer.alloc(0);
  const header = words(width, height, 32, upload ? 0x20000 : 0, (format << 20) >>> 0, (paletteFormat << 19) >>> 0,
    0, 0, 0, 0, 0, 0, pixelPart.length, palettePart.length, 0, 0);
  const native = chunk(0x15, chunk(1, Buffer.from('PS2\0'), words(0x3102)), string('test'), string(''),
    chunk(1, chunk(1, header), chunk(1, pixelPart, palettePart)));
  return chunk(0x16, chunk(1, words(1)), native);
}

const readDictionary = (options) => readTextures(Reader.over(dictionary(options)).expect(0x16))[0];

test('full colours of 32, 24 and 16 bits', () => {
  const one = { width: 2, height: 1 };
  const full = readDictionary({ ...one, format: 0, pixels: [1, 2, 3, 0x80, 4, 5, 6, 0x40] });
  assert.deepEqual([...full.rgba], [1, 2, 3, 255, 4, 5, 6, 128]);
  assert.deepEqual([full.name, full.filter, full.wrapU, full.wrapV, full.alpha], ['test', 'linear', 'repeat', 'clamp', 'blend']);
  const noAlpha = readDictionary({ ...one, format: 1, pixels: [1, 2, 3, 4, 5, 6] });
  assert.deepEqual([[...noAlpha.rgba], noAlpha.alpha], [[1, 2, 3, 255, 4, 5, 6, 255], 'none']);
  const small = readDictionary({ ...one, format: 2, pixels: [0x1f, 0x80, 0xe0, 0x03] });
  assert.deepEqual([[...small.rgba], small.alpha], [[255, 0, 0, 255, 0, 255, 0, 0], 'mask']);
});

const grey = (count, order = (i) => i) => Array.from({ length: count }, (_, i) => [order(i), order(i), order(i), 0x80]).flat();
const swapped = (i) => ((i & 0x18) === 0x08 || (i & 0x18) === 0x10 ? i ^ 0x18 : i);

test('pictures with palettes', () => {
  const eight = readDictionary({ width: 4, height: 1, format: 0x13, pixels: [0, 8, 16, 255], palette: grey(256) });
  assert.deepEqual([0, 1, 2, 3].map((i) => eight.rgba[i * 4]), [0, 16, 8, 255]);
  const four = readDictionary({ width: 4, height: 1, format: 0x14, pixels: [0x21, 0xf9], palette: grey(16) });
  assert.deepEqual([0, 1, 2, 3].map((i) => four.rgba[i * 4]), [1, 2, 9, 15]);
});

test('8-bit pictures uploaded as 32-bit ones', () => {
  const [width, height] = [64, 32];
  const picture = Uint8Array.from({ length: width * height }, (_, i) => (i * 7 + (i >> 6) * 13) & 255);
  // The usual formula for this upload, written the other way round from the reader's.
  const pixels = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const block = (y & ~15) * width + (x & ~15) * 2;
      const swap = (((y + 2) >> 2) & 1) * 4;
      const line = (((y & ~3) >> 1) + (y & 1)) & 7;
      const at = block + line * width * 2 + ((x + swap) & 7) * 4 + ((y >> 1) & 1) + ((x >> 2) & 2);
      pixels[at] = picture[y * width + x];
    }
  }
  const { rgba } = readDictionary({ width, height, format: 0x13, pixels, palette: grey(256, swapped), upload: [32, 16] });
  assert.deepEqual(rgba.filter((_, i) => i % 4 === 0), picture);
});

test('4-bit pictures uploaded as 16-bit ones use every pixel once', () => {
  const [width, height] = [32, 16];
  const seen = new Set();
  for (let digit = 0; digit < 3; digit += 1) {
    const pixels = Uint8Array.from({ length: 256 }, (_, i) => {
      const nibble = (n) => (n >> (digit * 4)) & 15;
      return nibble(i * 2) | (nibble(i * 2 + 1) << 4);
    });
    const { rgba } = readDictionary({ width, height, format: 0x14, pixels, palette: grey(16), upload: [16, 8] });
    for (let i = 0; i < width * height; i += 1) seen[i] = (seen[i] ?? 0) + (rgba[i * 4] << (digit * 4));
  }
  assert.equal(new Set(Object.values(seen)).size, width * height);
});

/** Reading may work or throw a plain Error, nothing else. */
function survives(reader, data, what) {
  try {
    reader(data);
    return true;
  } catch (error) {
    assert.equal(error.constructor, Error, `${what}: ${error.stack}`);
    return false;
  }
}

test('damaged files throw plain errors', () => {
  const samples = [
    [readModel, 'chr/001/mod/001.rp2'], // toon and skin
    [readModel, 'chr/099/mod/099.rp2'], // a 32-bit texture
    [readModel, 'chr/106/mod/106.rp2'], // several clumps
    [readModel, 'win/014/mod/014.rp2'],
    [readModel, 'map/010/010.rp2'],
    [readInks, 'chr/001/mod/001.ink'],
    [readPaints, 'chr/001/mod/001.pnt'],
  ];
  let seed = 1;
  const random = (limit) => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return Math.floor((seed / 0x80000000) * limit);
  };
  let refused = 0;
  for (const [reader, path] of samples) {
    const data = new Uint8Array(read(path));
    assert.ok(survives(reader, data, path));
    for (let i = 0; i < 12; i += 1) {
      const length = random(data.length);
      survives(reader, data.slice(0, length), `${path} cut to ${length}`);
    }
    assert.ok(!survives(reader, data.slice(0, data.length >> 1), `${path} cut in half`), path);
    for (let i = 0; i < 40; i += 1) {
      const broken = data.slice();
      const at = random(i % 2 ? Math.min(4000, data.length) : data.length);
      for (let k = 0; k < 4 && at + k < broken.length; k += 1) broken[at + k] = i % 3 ? random(256) : 255;
      if (!survives(reader, broken, `${path} broken at ${at}`)) refused += 1;
    }
  }
  assert.ok(refused > 20, `${refused} refused`);
  for (const reader of [readModel, readInks, readPaints]) {
    assert.ok(!survives(reader, new Uint8Array(100).fill(255), 'only ones'));
  }
});

test('reads from the middle of a larger buffer', () => {
  const data = read('chr/202/mod/202.rp2');
  const shifted = new Uint8Array(data.length + 7);
  shifted.set(data, 3);
  assert.deepEqual(readModel(shifted.subarray(3, 3 + data.length)), readModel(data));
  assert.ok(readModel(new Uint8Array(data).buffer).clumps.length);
  assert.ok(GEOMETRIES.some(({ geometry }) => geometry.flags & GEOMETRY.native));
});
