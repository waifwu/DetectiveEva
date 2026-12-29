// Whole RenderWare model files: textures, characters and objects ("clumps") and places ("worlds").

import { CHUNK, Reader } from './chunks.mjs';
import {
  GEOMETRY, buildTriangles, readNativeMesh, readPackedNormals, readSkin, readSplits, uvSetCount,
} from './mesh.mjs';
import { readString, readTextures, samplerOf } from './texture.mjs';
import { readNativeToonGeometry, readToonGeometry, readToonMaterial } from './toon.mjs';

const NOTES = '3dsmax User Properties';
const DEEPEST = 64; // plane sectors inside plane sectors

/** Lists of numbers or texts that the artists' tools attached: `[{ name, type, values }]`. */
function readUserData(reader) {
  if (!reader) return [];
  const lists = [];
  for (let left = reader.u32(); left > 0; left -= 1) {
    const name = reader.text(reader.u32());
    const type = ['', 'int', 'float', 'string'][reader.u32()];
    const count = reader.u32();
    if (!type || count * 4 > reader.left) throw new Error(`damaged user data: ${name}`);
    const read = { int: () => reader.i32(), float: () => reader.f32(), string: () => reader.text(reader.u32()) }[type];
    lists.push({ name, type, values: Array.from({ length: count }, read) });
  }
  return lists;
}

/**
 * The `name=value` notes the game looks up, such as `billboard=xy` or `tag=100`.
 * The first of two equal names counts, and "name =" is no match (0x29d150).
 */
export function notesOf(userData) {
  const notes = {};
  for (const line of userData.find(({ name }) => name === NOTES)?.values ?? []) {
    const at = line.indexOf('=');
    if (at > 0) notes[line.slice(0, at)] ??= line.slice(at + 1);
  }
  return notes;
}

/** Copies the four-number rows of a frame into right, up, at and position. */
function readFrame(reader) {
  const matrix = reader.floats(12);
  const parent = reader.i32();
  reader.skip(4); // flags from when the file was made
  return { parent, matrix, bone: null, userData: [] };
}

/** The bones' order, kept in one frame of the clump. */
function readBones(reader, count) {
  reader.skip(8); // flags and the size of a keyframe
  const bones = [];
  for (let i = 0; i < count; i += 1) bones.push({ id: reader.i32(), index: reader.u32(), flags: reader.u32() });
  return bones;
}

function readFrames(reader) {
  const body = reader.expect(CHUNK.struct);
  const count = body.u32();
  const frames = [];
  let bones = [];
  for (let i = 0; i < count; i += 1) {
    const frame = readFrame(body);
    if (frame.parent >= i) throw new Error('damaged model: a frame comes before its parent');
    frames.push(frame);
  }
  for (const frame of frames) {
    const extra = reader.extension();
    const hierarchy = extra.get(CHUNK.hierarchy);
    if (hierarchy) {
      hierarchy.skip(4); // version
      frame.bone = hierarchy.i32();
      const size = hierarchy.u32();
      if (size) bones = readBones(hierarchy, size);
    }
    frame.userData = readUserData(extra.get(CHUNK.userData));
  }
  return { frames, bones };
}

/** Names of the UV animations on a material, from the dictionary in the same file. */
function readUvAnimationNames(reader) {
  const body = reader.expect(CHUNK.struct);
  const names = [];
  for (let mask = body.u32(); mask; mask >>>= 1) if (mask & 1) names.push(body.text(32));
  return names;
}

function readEffect(extra) {
  const effect = extra.get(CHUNK.effects);
  const animation = extra.get(CHUNK.uvAnimation);
  if (!effect && !animation) return null;
  return {
    type: effect ? effect.u32() : 0, // 5 moves the texture
    uvAnimations: animation ? readUvAnimationNames(animation) : [],
  };
}

function readMaterial(reader) {
  const body = reader.expect(CHUNK.struct);
  body.skip(4);
  const color = [...body.bytes(4)];
  body.skip(4);
  const textured = body.u32() !== 0;
  const [ambient, specular, diffuse] = body.floats(3);
  const texture = { texture: null, filter: 'none', wrapU: 'none', wrapV: 'none' };
  if (textured) {
    const part = reader.expect(CHUNK.texture);
    Object.assign(texture, samplerOf(part.expect(CHUNK.struct).u32()));
    texture.texture = readString(part);
  }
  const extra = reader.extension();
  const toon = extra.get(CHUNK.toon);
  return {
    color, ambient, diffuse, specular, ...texture, effect: readEffect(extra), toon: toon ? readToonMaterial(toon) : null,
  };
}

function readMaterials(reader) {
  const body = reader.expect(CHUNK.struct);
  const materials = [];
  for (let left = body.u32(); left > 0; left -= 1) {
    const same = body.i32(); // the number of an earlier material, or -1 for a new one
    if (same >= materials.length) throw new Error('damaged model: no such material');
    materials.push(same < 0 ? readMaterial(reader.expect(CHUNK.material)) : materials[same]);
  }
  return materials;
}

/** Groups point at `materials`, starting at number `first`. */
function finishMesh(mesh, splits, materials, first = 0) {
  const { indices, groups } = buildTriangles(splits, mesh.positions.length / 3);
  for (const group of groups) {
    group.material += first;
    if (group.material >= materials.length) throw new Error('damaged model: no such material');
  }
  return { ...mesh, indices, groups, materials };
}

function readPlainVertices(body, flags, count, triangleCount) {
  const colors = flags & GEOMETRY.colors ? body.bytes(count * 4).slice() : null;
  const uvs = [];
  for (let i = 0; i < uvSetCount(flags); i += 1) uvs.push(body.floats(count * 2));
  body.skip(triangleCount * 8); // the same triangles as in the splits
  return { colors, uvs };
}

function readGeometry(reader) {
  const body = reader.expect(CHUNK.struct);
  const [flags, triangleCount, vertexCount, shapes] = body.words(4);
  if (shapes !== 1) throw new Error(`a geometry with ${shapes} shapes`);
  const native = (flags & GEOMETRY.native) !== 0;
  let mesh = native ? null : readPlainVertices(body, flags, vertexCount, triangleCount);
  const sphere = [...body.floats(4)];
  const hasPositions = body.u32() !== 0;
  const hasNormals = body.u32() !== 0;
  if (mesh) {
    if (!hasPositions) throw new Error('a geometry without positions');
    mesh.positions = body.floats(vertexCount * 3);
    mesh.normals = hasNormals ? body.floats(vertexCount * 3) : null;
  }
  const materials = readMaterials(reader.expect(CHUNK.materials));
  const extra = reader.extension();
  if (!extra.has(CHUNK.splits)) throw new Error('a geometry without splits');
  const splits = readSplits(extra.get(CHUNK.splits), native);
  let weights = null;
  if (native) {
    if (!extra.has(CHUNK.nativeMesh)) throw new Error('a native geometry without its data');
    ({ weights, ...mesh } = readNativeMesh(extra.get(CHUNK.nativeMesh), splits, flags));
  }
  const skin = extra.has(CHUNK.skin) ? readSkin(extra.get(CHUNK.skin), vertexCount, weights) : null;
  const toon = extra.get(CHUNK.toon);
  return {
    ...finishMesh(mesh, splits, materials),
    skin,
    sphere,
    flags,
    triangleCount,
    toon: toon ? (native ? readNativeToonGeometry : readToonGeometry)(toon) : null,
    userData: readUserData(extra.get(CHUNK.userData)),
  };
}

function readAtomic(reader, clump) {
  const [frame, geometry, flags] = reader.expect(CHUNK.struct).words(3);
  if (frame >= clump.frames.length || geometry >= clump.geometries.length) throw new Error('damaged model: loose atomic');
  const extra = reader.extension();
  const rights = extra.get(CHUNK.rightToRender);
  return {
    frame,
    geometry,
    flags,
    rightToRender: rights ? { plugin: rights.u32(), pipeline: rights.u32() } : null,
    matfx: extra.get(CHUNK.effects)?.u32() === 1,
  };
}

function readCamera(reader, frame) {
  const body = reader.expect(CHUNK.struct);
  const [width, height, offsetX, offsetY, near, far, fog] = body.floats(7);
  return { frame, width, height, offsetX, offsetY, near, far, fog, parallel: body.u32() === 2 };
}

function readClump(reader, name) {
  const [atomicCount, , cameraCount] = reader.expect(CHUNK.struct).words(3);
  const clump = { name, ...readFrames(reader.expect(CHUNK.frames)), geometries: [], atomics: [], cameras: [] };
  const list = reader.expect(CHUNK.geometries);
  for (let left = list.expect(CHUNK.struct).u32(); left > 0; left -= 1) {
    clump.geometries.push(readGeometry(list.expect(CHUNK.geometry)));
  }
  for (let left = atomicCount; left > 0; left -= 1) clump.atomics.push(readAtomic(reader.expect(CHUNK.atomic), clump));
  for (let left = cameraCount; left > 0; left -= 1) {
    const frame = reader.expect(CHUNK.struct).u32();
    clump.cameras.push(readCamera(reader.expect(CHUNK.camera), frame));
  }
  return clump;
}

/** One piece of a place, in the same form as a clump's geometry. */
function readAtomicSector(reader, flags, materials) {
  const body = reader.expect(CHUNK.struct);
  const [first, triangleCount, vertexCount] = body.words(3);
  const box = [...body.floats(6)]; // lowest corner, highest corner
  body.skip(8);
  const positions = body.floats(vertexCount * 3);
  const normals = flags & GEOMETRY.normals ? readPackedNormals(body.bytes(vertexCount * 4), vertexCount, 4) : null;
  const mesh = { positions, normals, ...readPlainVertices(body, flags, vertexCount, triangleCount) };
  const extra = reader.extension();
  const splits = extra.has(CHUNK.splits) ? readSplits(extra.get(CHUNK.splits), false) : [];
  return {
    ...finishMesh(mesh, splits, materials, first),
    skin: null,
    box,
    flags,
    triangleCount,
    toon: null,
    userData: readUserData(extra.get(CHUNK.userData)),
  };
}

/** The place is cut in two again and again. Keeps the pieces, drops the cuts. */
function readSector({ type, body }, world, depth) {
  if (type === CHUNK.atomicSector) {
    world.sectors.push(readAtomicSector(body, world.flags, world.materials));
    return;
  }
  if (type !== CHUNK.planeSector || depth > DEEPEST) throw new Error(`damaged place: sector ${type.toString(16)}`);
  body.expect(CHUNK.struct);
  for (let side = 0; side < 2; side += 1) readSector(needChunk(body), world, depth + 1);
}

function needChunk(reader) {
  const next = reader.chunk();
  if (!next) throw new Error('damaged file: a chunk is missing');
  return next;
}

function readWorld(reader, name) {
  const body = reader.expect(CHUNK.struct);
  body.skip(36); // counts, and an origin that is always 0
  const flags = body.u32();
  const [maxX, maxY, maxZ, ...min] = body.floats(6);
  const materials = readMaterials(reader.expect(CHUNK.materials));
  const world = { name, flags, box: [...min, maxX, maxY, maxZ], materials, sectors: [] };
  readSector(needChunk(reader), world, 0);
  return world;
}

/** The name in front of an object, such as `RootBox`. */
function readGroupName(reader) {
  reader.skip(4);
  return readString(reader);
}

/**
 * Reads an `.rp2` model. `uvAnimations` is the whole chunk 0x2b, header included,
 * for the animation reader. Damaged files throw.
 */
export function readModel(data) {
  const model = { textures: [], clumps: [], worlds: [], uvAnimations: null };
  const file = Reader.over(data);
  let name = '';
  for (const { type, start, end, body } of file.chunks()) {
    if (type === CHUNK.textures) model.textures.push(...readTextures(body));
    else if (type === CHUNK.groupStart) name = readGroupName(body);
    else if (type === CHUNK.groupEnd) name = '';
    else if (type === CHUNK.clump) model.clumps.push(readClump(body, name));
    else if (type === CHUNK.world) model.worlds.push(readWorld(body, name));
    else if (type === CHUNK.uvAnimations) model.uvAnimations = new Reader(file.view, start, end).bytes(end - start).slice();
  }
  return model;
}
