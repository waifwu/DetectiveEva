// Turns a model with its clips into one glTF 2.0 file (.glb), which Blender and most 3D viewers open.

import { createHash } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';
import { createPose, readUvAnimations, samplePose } from '../formats/animation.mjs';
import { notesOf } from '../formats/model.mjs';

const METRES = 0.01; // the game counts in centimetres
const CUTOFF = 0.703; // the least alpha that is drawn where nothing is see-through (0x224a48)
const BLENDS = [null, 'blend', 'add', 'sub', 'mul', 'invert']; // the scripts' names for `transparent=N`
const PLAIN_INK = { thickness: 3, color: [0, 0, 0, 255] }; // where a material names none (0x28d5f0)

const MAGIC = 0x46546c67; // "glTF"
const COMPONENTS = new Map([[Uint8Array, 5121], [Uint16Array, 5123], [Uint32Array, 5125], [Float32Array, 5126]]);
const WIDTHS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const TARGETS = { vertices: 34962, indices: 34963 };
const FILTERS = { nearest: 9728, linear: 9729, linearMipLinear: 9987 };
const WRAPS = { repeat: 10497, mirror: 33648, clamp: 33071 };

const bytesOf = (values) => new Uint8Array(values.buffer, values.byteOffset, values.byteLength);
const padded = (size) => Math.ceil(size / 4) * 4;

function pngChunk(type, data) {
  const chunk = Buffer.alloc(data.length + 12);
  chunk.writeUInt32BE(data.length);
  chunk.write(type, 4, 'latin1');
  chunk.set(data, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), data.length + 8);
  return chunk;
}

/** A PNG file. The alpha is left out if `opaque`. */
export function encodePng({ width, height, rgba }, opaque = false) {
  const step = opaque ? 3 : 4;
  const rows = Buffer.alloc((width * step + 1) * height); // each row starts with a 0, for "not filtered"
  for (let i = 0; i < width * height; i += 1) {
    const at = i * step + Math.floor(i / width) + 1;
    for (let k = 0; k < step; k += 1) rows[at + k] = rgba[i * 4 + k];
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width);
  head.writeUInt32BE(height, 4);
  head.set([8, opaque ? 2 : 6], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', head), pngChunk('IDAT', deflateSync(rows)), pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function rangeOf(values, width) {
  const min = Array(width).fill(Infinity);
  const max = Array(width).fill(-Infinity);
  values.forEach((value, i) => {
    min[i % width] = Math.min(min[i % width], value);
    max[i % width] = Math.max(max[i % width], value);
  });
  return { min, max };
}

/** The container: lists of things that point at each other by number, and the bytes they use. */
class Glb {
  #views = [];
  #keys = null;
  #known = new Map();

  json = { asset: { version: '2.0', generator: 'Meitantei Evangelion converter' } };

  /** Adds to one of glTF's lists and gives the thing's number. The lists may not be empty, so they start here. */
  add(list, item) {
    this.json[list] ??= [];
    return this.json[list].push(item) - 1;
  }

  #once(key, make) {
    if (!this.#known.has(key)) this.#known.set(key, make());
    return this.#known.get(key);
  }

  /** Adds an item, or finds the equal one that is there. */
  share(list, item) {
    return this.#once(`${list} ${JSON.stringify(item)}`, () => this.add(list, item));
  }

  #openView(target) {
    this.#views.push({ parts: [], size: 0, target });
    return this.#views.length - 1;
  }

  #append(view, bytes) {
    const { parts, size } = this.#views[view];
    parts.push(bytes);
    this.#views[view].size += bytes.length;
    return size;
  }

  /**
   * Stores numbers, equal ones only once. `use` is `vertices`, `indices`, `bones` or `keys`.
   * Keys come in thousands of short lists, so they share one view.
   */
  accessor(use, values, type, { normalized = false, range = false } = {}) {
    if (values instanceof Float32Array && !values.every(Number.isFinite)) throw new Error('damaged file: not a number');
    const componentType = COMPONENTS.get(values.constructor);
    const bytes = bytesOf(values);
    const key = [use, type, componentType, normalized, range, createHash('sha1').update(bytes).digest('latin1')];
    return this.#once(key.join(), () => {
      const bufferView = use === 'keys' ? (this.#keys ??= this.#openView()) : this.#openView(TARGETS[use]);
      return this.add('accessors', {
        bufferView,
        byteOffset: this.#append(bufferView, bytes),
        componentType,
        ...(normalized && { normalized }),
        count: values.length / WIDTHS[type],
        type,
        ...(range && rangeOf(values, WIDTHS[type])),
      });
    });
  }

  image(name, png) {
    const bufferView = this.#openView();
    this.#append(bufferView, png);
    return this.add('images', { name, mimeType: 'image/png', bufferView });
  }

  toBytes() {
    let size = 0;
    const bufferViews = this.#views.map((view) => {
      const byteOffset = padded(size);
      size = byteOffset + view.size;
      return { buffer: 0, byteOffset, byteLength: view.size, target: view.target };
    });
    size = padded(size);
    const all = size ? { ...this.json, bufferViews, buffers: [{ byteLength: size }] } : this.json;
    const text = Buffer.from(JSON.stringify(all));
    const binary = 20 + padded(text.length);
    const file = Buffer.alloc(size ? binary + 8 + size : binary);
    file.fill(' ', 20, binary);
    file.set(text, 20);
    [MAGIC, 2, file.length, binary - 20].forEach((word, i) => file.writeUInt32LE(word, i * 4));
    file.write('JSON', 16, 'latin1');
    if (!size) return file;
    file.writeUInt32LE(size, binary);
    file.write('BIN\0', binary + 4, 'latin1');
    this.#views.forEach(({ parts }, i) => {
      let at = binary + 8 + bufferViews[i].byteOffset;
      for (const part of parts) {
        file.set(part, at);
        at += part.length;
      }
    });
    return file;
  }
}

/** Rows right, up and at, as a quaternion. They are the columns of the matrix in glTF. */
function quaternionOf([[a, b, c], [d, e, f], [g, h, i]]) {
  const trace = a + e + i;
  let q;
  if (trace > 0) q = [f - h, g - c, b - d, trace + 1];
  else if (a > e && a > i) q = [1 + a - e - i, b + d, g + c, f - h];
  else if (e > i) q = [b + d, 1 + e - a - i, f + h, g - c];
  else q = [g + c, f + h, 1 + i - a - e, b - d];
  const length = Math.hypot(...q);
  return q.map((n) => n / length);
}

/** A frame's matrix in parts. Mirrored ones get a scale of -1 on all axes, as in the clips. */
function placeOf(matrix) {
  const rows = [0, 3, 6].map((at) => [...matrix.subarray(at, at + 3)]);
  const [[a, b, c], [d, e, f], [g, h, i]] = rows;
  const side = a * (e * i - f * h) + b * (f * g - d * i) + c * (d * h - e * g) < 0 ? -1 : 1;
  const scale = rows.map((row) => side * Math.hypot(...row));
  return {
    translation: [...matrix.subarray(9, 12)],
    rotation: quaternionOf(rows.map((row, axis) => row.map((n) => n / scale[axis]))),
    scale,
  };
}

/** The game mixes stored colours. glTF mixes light, so factors are bent the same way as the textures. */
const toLight = (value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);

const LIGHT = Uint16Array.from({ length: 256 }, (_, i) => Math.round(toLight(i / 255) * 0xffff));

const lightColors = (colors) => Uint16Array.from(colors, (value, i) => (i % 4 === 3 ? value * 257 : LIGHT[value]));

/** The artists' notes, with numbers as numbers. */
function noteExtras(userData) {
  const read = (text) => (/^-?\d+(\.\d+)?$/.test(text) ? Number(text) : text);
  return Object.fromEntries(Object.entries(notesOf(userData)).map(([key, text]) => [key.trim(), read(text.trim())]));
}

/** Places are cut into boxes for the PS2. They become one mesh again. */
function joinSectors({ materials, sectors }) {
  const starts = [];
  let count = 0;
  for (const { positions } of sectors) {
    starts.push(count);
    count += positions.length / 3;
  }
  const join = (Type, lists) => {
    const all = new Type(lists.reduce((sum, list) => sum + list.length, 0));
    let at = 0;
    for (const list of lists) {
      all.set(list, at);
      at += list.length;
    }
    return all;
  };
  const Index = count > 0xffff ? Uint32Array : Uint16Array;
  const runs = materials.map((_, material) => sectors.flatMap(({ indices, groups }, i) => groups
    .filter((group) => group.material === material)
    .map((group) => Index.from(indices.subarray(group.start, group.start + group.count), (vertex) => vertex + starts[i]))));
  let start = 0;
  const groups = runs.map((lists, material) => {
    const group = { start, count: lists.reduce((sum, list) => sum + list.length, 0), material };
    start += group.count;
    return group;
  });
  const [{ normals, uvs, colors }] = sectors;
  return {
    positions: join(Float32Array, sectors.map((sector) => sector.positions)),
    normals: normals && join(Float32Array, sectors.map((sector) => sector.normals)),
    uvs: uvs.map((_, set) => join(Float32Array, sectors.map((sector) => sector.uvs[set]))),
    colors: colors && join(Uint8Array, sectors.map((sector) => sector.colors)),
    indices: join(Index, runs.flat()),
    groups,
    materials,
    skin: null,
    toon: null,
  };
}

const PATHS = [
  { path: 'rotation', size: 4, type: 'VEC4', slack: 1e-5 },
  { path: 'translation', size: 3, type: 'VEC3', slack: 1e-4 },
  { path: 'scale', size: 3, type: 'VEC3', slack: 1e-5 },
];

/** One bone's keys as glTF wants them: times that rise, and unit rotations that never jump to the other sign. */
function cleanTrack({ times, rotations, positions, scales }, rest) {
  const kept = [];
  times.forEach((time, i) => {
    while (kept.length && times[kept.at(-1)] >= time) kept.pop();
    kept.push(i);
  });
  const pick = (list, size) => Float32Array.from({ length: kept.length * size }, (_, i) => (
    list[kept[Math.floor(i / size)] * size + (i % size)]));
  const rotation = pick(rotations, 4);
  let before = rest.rotation;
  for (let at = 0; at < rotation.length; at += 4) {
    const q = rotation.subarray(at, at + 4);
    const sign = q.reduce((sum, n, k) => sum + n * before[k], 0) < 0 ? -1 : 1;
    const length = Math.hypot(...q) * sign;
    q.forEach((n, k) => { q[k] = n / length; });
    before = q;
  }
  return {
    times: pick(times, 1),
    rotation,
    translation: pick(positions, 3),
    scale: scales ? pick(scales, 3) : new Float32Array(kept.length * 3).fill(1), // the pose replaces the frame's own
  };
}

const channelOf = (part, bone, { path }) => `${part.nodes[0]} ${bone} ${path}`;

/** Whether every key is the same as `wanted`, give or take. */
const stays = (values, wanted, { size, slack }) => values.every((value, i) => Math.abs(value - wanted[i % size]) <= slack);

function cutAnimation(animation, from, to) {
  const ends = [from, to].map((time) => samplePose(animation, time, createPose(animation.tracks.length, true)));
  const tracks = animation.tracks.map((track, bone) => {
    const inside = [...track.times.keys()].filter((i) => track.times[i] > from && track.times[i] < to);
    const cut = (list, size) => {
      const [first, last] = ends.map((pose) => pose[list].subarray(bone * size, (bone + 1) * size));
      const between = inside.flatMap((i) => [...track[list].subarray(i * size, (i + 1) * size)]);
      return Float32Array.from([...first, ...between, ...last]);
    };
    return {
      times: Float32Array.from([0, ...inside.map((i) => track.times[i] - from), to - from]),
      rotations: cut('rotations', 4),
      positions: cut('positions', 3),
      scales: track.scales && cut('scales', 3),
    };
  });
  return { name: animation.name, duration: to - from, tracks };
}

/**
 * The parts of a place move by themselves for ever (0x3022f0), and take equally long in every
 * file: the clip `loop`. Parts that stand still until a script starts them, or that repeat
 * only a piece of their animation, get a clip with their own name (0x304520).
 */
export function clipsOfPlace(model, animations, curves = null) {
  const loop = { name: 'loop', animations: [], curves };
  const clips = [];
  for (const animation of animations) {
    const frames = model.clumps.find(({ name }) => name === animation.name)?.frames ?? [];
    const { animhalt, animstart = 0, animend } = Object.assign({}, ...frames.map(({ userData }) => noteExtras(userData)));
    if (animend > animstart) {
      const end = Math.min(animend / 60, animation.duration);
      clips.push({ name: animation.name, animations: [cutAnimation(animation, animstart / 60, end)] });
    } else if (animhalt) {
      clips.push({ name: animation.name, animations: [animation] });
    } else {
      loop.animations.push(animation);
    }
  }
  return loop.animations.length ? [loop, ...clips] : clips;
}

class Conversion {
  #glb = new Glb();
  #source;
  #parts = [];
  #scene = [];
  #images = new Map();
  #movingTextures;

  counts = { clips: 0, animations: 0, meshes: 0, textures: 0 }; // a clip counts once for each part it moves
  leftOut = [];

  constructor(source) {
    this.#source = source;
    const { name, model, clips = [] } = source;
    const moving = model.uvAnimations ? readUvAnimations(model.uvAnimations) : [];
    this.#movingTextures = new Map(moving.map((one) => [one.name, one]));
    const root = this.#glb.add('nodes', { name, scale: [METRES, METRES, METRES] });
    this.#scene.push(root);
    for (const world of model.worlds) this.#addWorld(world, root);
    for (const clump of model.clumps) this.#addFrames(clump);
    for (const part of this.#parts) {
      this.#adopt(this.#holderOf(part) ?? root, part.nodes[0]);
      this.#addMeshes(part);
    }
    this.#addClips(clips);
    this.counts.textures = this.#images.size;
  }

  toBytes() {
    const { json } = this.#glb;
    json.asset.extras = { source: this.#source.name, unitsPerMetre: 1 / METRES };
    if (this.leftOut.length) json.asset.extras.clipsForOtherSkeletons = this.leftOut;
    if (json.materials) json.extensionsUsed = ['KHR_materials_unlit'];
    json.scene = this.#glb.add('scenes', { name: this.#source.name, nodes: this.#scene });
    return this.#glb.toBytes();
  }

  #adopt(parent, child) {
    const node = this.#glb.json.nodes[parent];
    node.children ??= [];
    node.children.push(child);
  }

  #addWorld(world, root) {
    if (!world.sectors.length) return;
    const name = world.name || 'world';
    const mesh = this.#mesh(joinSectors(world), name, {});
    if (mesh !== null) this.#adopt(root, this.#glb.add('nodes', { name, mesh }));
  }

  /** One node for each frame, named by its bone's number. */
  #addFrames(clump) {
    const rests = clump.frames.map(({ matrix }) => placeOf(matrix));
    const nodes = clump.frames.map(({ bone, userData }, i) => {
      const own = bone === null ? `frame${i}` : bone;
      const extras = { ...(bone !== null && { bone }), ...noteExtras(userData) };
      return this.#glb.add('nodes', {
        name: i ? `${clump.name}_${own}` : clump.name,
        ...rests[i],
        ...(Object.keys(extras).length && { extras }),
      });
    });
    clump.frames.forEach(({ parent }, i) => { if (parent >= 0) this.#adopt(nodes[parent], nodes[i]); });
    const frameOf = new Map(clump.frames.map(({ bone }, i) => [bone, i]));
    this.#parts.push({ clump, nodes, rests, frameOf, joints: clump.bones.map(({ id }) => frameOf.get(id)) });
  }

  /** `clumplink=ID` hangs a whole part, such as a pair of wings, on a bone of another one (0x2a5130). */
  #holderOf(part) {
    for (const { userData } of part.clump.frames) {
      const { clumplink } = noteExtras(userData);
      if (clumplink === undefined) continue;
      const other = this.#parts.find((one) => one !== part && one.frameOf.has(clumplink));
      return other?.nodes[other.frameOf.get(clumplink)];
    }
    return undefined;
  }

  #addMeshes({ clump, nodes, joints }) {
    clump.atomics.forEach(({ frame, geometry: number }, i) => {
      const geometry = clump.geometries[number];
      const name = `${clump.name}_mesh${i}`;
      const mesh = this.#mesh(geometry, name, noteExtras(clump.frames[frame].userData));
      if (mesh === null) return;
      if (geometry.skin) {
        // Only its bones move a skinned mesh, so it stands beside the skeleton.
        this.#scene.push(this.#glb.add('nodes', { name, mesh, skin: this.#skin(clump, nodes, joints, geometry.skin) }));
        return;
      }
      const holder = this.#glb.json.nodes[nodes[frame]];
      if (holder.mesh === undefined) holder.mesh = mesh;
      else this.#adopt(nodes[frame], this.#glb.add('nodes', { name, mesh }));
    });
  }

  #skin(clump, nodes, joints, { inverseBind }) {
    return this.#glb.share('skins', {
      name: clump.name,
      skeleton: nodes[0],
      joints: joints.map((frame) => nodes[frame]),
      inverseBindMatrices: this.#glb.accessor('bones', inverseBind, 'MAT4'),
    });
  }

  /** One primitive for each material. Null if there is nothing to draw. */
  #mesh(geometry, name, notes) {
    const { indices, groups, materials } = geometry;
    const drawn = groups.filter(({ count }) => count);
    if (!drawn.length) return null;
    const attributes = this.#attributes(geometry);
    this.counts.meshes += 1;
    return this.#glb.add('meshes', {
      name,
      primitives: drawn.map(({ start, count, material }) => ({
        attributes,
        indices: this.#glb.accessor('indices', indices.subarray(start, start + count), 'SCALAR'),
        material: this.#material(materials[material], notes, geometry.toon),
      })),
    });
  }

  #attributes({ positions, normals, uvs, colors, skin, toon }) {
    const store = (values, type, options) => this.#glb.accessor('vertices', values, type, options);
    const attributes = { POSITION: store(positions, 'VEC3', { range: true }) };
    if (normals) attributes.NORMAL = store(normals, 'VEC3');
    uvs.forEach((uv, i) => { attributes[`TEXCOORD_${i}`] = store(uv, 'VEC2'); });
    // White changes nothing, and toon shading never looks at vertex colours (0x1420a0).
    if (colors && !toon && colors.some((value) => value !== 255)) {
      attributes.COLOR_0 = store(lightColors(colors), 'VEC4', { normalized: true });
    }
    if (skin) {
      const { indices, weights } = skin;
      const sums = Float32Array.from({ length: weights.length / 4 }, (_, i) => (
        weights[i * 4] + weights[i * 4 + 1] + weights[i * 4 + 2] + weights[i * 4 + 3]));
      attributes.JOINTS_0 = store(indices.map((bone, i) => (weights[i] ? bone : 0)), 'VEC4');
      attributes.WEIGHTS_0 = store(weights.map((weight, i) => weight / sums[i >> 2]), 'VEC4');
    }
    return attributes;
  }

  #material(material, notes, toon) {
    const [red, green, blue, alpha] = material.color.map((value) => value / 255);
    const blend = BLENDS[notes.transparent ?? 0] ?? null;
    const image = material.texture ? this.#image(material.texture) : null;
    const extras = {
      ...(blend && { blend }),
      ...(alpha === 0 && { alpha }), // invisible until a curve raises it, and shown here all the same
      ...(toon && material.toon && { toon: this.#toonExtras(material.toon, toon) }),
      ...this.#movingTexture(material),
    };
    return this.#glb.share('materials', {
      name: [material.texture ?? 'plain', blend].filter(Boolean).join(' '),
      pbrMetallicRoughness: {
        baseColorFactor: [toLight(red), toLight(green), toLight(blue), alpha || 1],
        ...(image && { baseColorTexture: { index: this.#texture(image.number, material) } }),
        metallicFactor: 0,
        roughnessFactor: 1,
      },
      ...(blend && { alphaMode: 'BLEND' }),
      ...(!blend && image?.holes && { alphaMode: 'MASK', alphaCutoff: CUTOFF }),
      // Only maps and plain models lose their back faces (0x22c8c0, 0x349060, 0x4893b0).
      ...((toon || this.#source.twoSided) && { doubleSided: true }),
      extensions: { KHR_materials_unlit: {} },
      ...(Object.keys(extras).length && { extras }),
    });
  }

  #toonExtras({ paint, ink }, toon) {
    const { inks = [], paints = [] } = this.#source;
    const inkName = toon.inks[ink] ?? null;
    const paintName = paint ?? toon.paint;
    const { thickness, color } = inks.find(({ name }) => name === inkName) ?? PLAIN_INK;
    const picture = paints.find(({ name }) => name === paintName)?.texture ?? null;
    return { paint: paintName, paintPicture: picture, ink: inkName, inkThickness: thickness, inkColor: color };
  }

  /** The keys are rows of angle, scale u, scale v, slant, offset u, offset v (0x182058). */
  #movingTexture({ effect }) {
    const animation = this.#movingTextures.get(effect?.uvAnimations[0]);
    if (!animation) return {};
    const [{ times, values }] = animation.tracks;
    const keys = [...times.keys()].map((i) => [...values.subarray(i * 6, i * 6 + 6)]);
    return { movingTexture: { name: animation.name, times: [...times], keys } };
  }

  /** `holes` tells whether some of it is less than opaque. */
  #image(name) {
    if (!this.#images.has(name)) {
      const texture = this.#source.model.textures.find((one) => one.name === name);
      const png = this.#source.picture?.(name, texture);
      const image = png ? { holes: true, png } : texture && {
        holes: texture.alpha !== 'none', png: encodePng(texture, texture.alpha === 'none'),
      };
      this.#images.set(name, image ? { number: this.#glb.image(name, image.png), holes: image.holes } : null);
    }
    return this.#images.get(name);
  }

  #texture(source, { filter, wrapU, wrapV }) {
    const sampler = this.#glb.share('samplers', {
      magFilter: filter === 'nearest' ? FILTERS.nearest : FILTERS.linear,
      minFilter: FILTERS[filter] ?? FILTERS.linear,
      wrapS: WRAPS[wrapU] ?? WRAPS.repeat,
      wrapT: WRAPS[wrapV] ?? WRAPS.repeat,
    });
    return this.#glb.share('textures', { sampler, source });
  }

  /** The part an animation is for. A name in other letters does nothing in the game, but is clear enough here. */
  #partOf(name) {
    return this.#parts.find(({ clump }) => clump.name === name)
      ?? this.#parts.find(({ clump }) => clump.name.toLowerCase() === name.toLowerCase());
  }

  /**
   * A bone's rotation, place or size is written in every clip or in none, and in none only if it
   * never leaves the model's own pose. So no clip depends on the one that was shown before.
   */
  #addClips(clips) {
    const ready = clips.map((clip) => ({ ...clip, moves: this.#movesOf(clip) }));
    const moving = new Set();
    for (const { part, tracks } of ready.flatMap(({ moves }) => moves)) {
      tracks.forEach((track, bone) => {
        const rest = part.rests[part.joints[bone]];
        for (const way of PATHS) {
          // The first bone always counts, to keep the length of a clip in which nothing happens.
          if (bone === 0 || !stays(track[way.path], rest[way.path], way)) moving.add(channelOf(part, bone, way));
        }
      });
    }
    for (const clip of ready) this.#addAnimation(clip, moving);
  }

  #movesOf({ name, animations }) {
    const moves = [];
    for (const animation of animations) {
      const part = this.#partOf(animation.name);
      if (part?.joints.length !== animation.tracks.length) {
        this.leftOut.push(name);
        continue;
      }
      moves.push({ part, tracks: animation.tracks.map((track, bone) => cleanTrack(track, part.rests[part.joints[bone]])) });
    }
    this.counts.clips += moves.length;
    return moves;
  }

  #addAnimation({ name, moves, curves }, moving) {
    const channels = [];
    const samplers = [];
    for (const { part, tracks } of moves) {
      tracks.forEach((track, bone) => {
        for (const way of PATHS) {
          if (!moving.has(channelOf(part, bone, way))) continue;
          channels.push({
            sampler: samplers.push(this.#sampler(track, way)) - 1,
            target: { node: part.nodes[part.joints[bone]], path: way.path },
          });
        }
      });
    }
    if (!channels.length) return;
    this.counts.animations += 1;
    this.#glb.add('animations', { name, channels, samplers, ...(curves && { extras: { curves: curveExtras(curves) } }) });
  }

  #sampler(track, way) {
    const { times } = track;
    const values = track[way.path];
    const still = times.length > 2 && stays(values, values.subarray(0, way.size), way);
    const shorter = (list, size) => Float32Array.from([...list.subarray(0, size), ...list.subarray(-size)]);
    return {
      input: this.#glb.accessor('keys', still ? shorter(times, 1) : times, 'SCALAR', { range: true }),
      output: this.#glb.accessor('keys', still ? shorter(values, way.size) : values, way.type),
    };
  }
}

/** glTF has no moving colours and transparency. `target` is a mesh's number or, from 100 up, a bone's (0x2a4ca0). */
function curveExtras({ tracks }) {
  const short = (list) => Array.from(list, (value) => Number(value.toPrecision(6)));
  return tracks.map(({ channel, target, times, values }) => ({
    channel, target, times: short(times.map((frame) => frame / 60)), values: short(values),
  }));
}

/**
 * `clips` are `{ name, animations, curves }` with the results of `readAnimations` and `readCurves`.
 * `picture(name, texture)` may give a PNG file in place of a texture. Gives the file's `bytes`,
 * how much is in it (`counts`), and the clips that were made for another skeleton (`leftOut`).
 */
export function toGlb(source) {
  const conversion = new Conversion(source);
  return { bytes: conversion.toBytes(), counts: conversion.counts, leftOut: conversion.leftOut };
}
