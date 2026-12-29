// Everything the graphics card needs of one model file, made once. Figures borrow it.

import {
  BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataTexture, FloatType, IntType, LinearFilter,
  LinearMipmapLinearFilter, Matrix4, MirroredRepeatWrapping, NearestFilter, NoColorSpace, RGBAFormat,
  RepeatWrapping, Sphere, Texture, Vector3,
} from '../vendor/three/three.module.js';
import { translatedPicture } from '../../engine/translation.mjs';
import { readUvAnimations } from '../../formats/animation.mjs';
import { notesOf } from '../../formats/model.mjs';
import { readPicture } from '../disc.mjs';
import { Figure, PlaceFigure } from './figure.mjs';
import { BLEND, WHITE } from './materials.mjs';

const WRAPS = { repeat: RepeatWrapping, mirror: MirroredRepeatWrapping, clamp: ClampToEdgeWrapping };
const NO_INK = { thickness: 3, color: [0, 0, 0, 255] }; // for a name that isn't in the file (0x28d5f0)
const AXES = { x: 1, y: 2, z: 4 }; // the bits of `billboard=` (0x2a5130)
const SHAPE_WIDTH = 1024; // texels in a line of the table for outlines

/** A picture beside the models, ready for a texture, or null if there is none. */
export async function loadPicture(path) {
  const picture = await readPicture(path);
  return picture && createImageBitmap(picture, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
}

function settle(texture, { filter, wrapU, wrapV }) {
  texture.colorSpace = NoColorSpace;
  texture.flipY = false;
  texture.premultiplyAlpha = false;
  texture.wrapS = WRAPS[wrapU] ?? ClampToEdgeWrapping;
  texture.wrapT = WRAPS[wrapV] ?? ClampToEdgeWrapping;
  texture.magFilter = filter === 'nearest' ? NearestFilter : LinearFilter;
  texture.minFilter = texture.magFilter;
  if (filter === 'linearMipLinear') {
    texture.minFilter = LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
  }
  return texture;
}

const textureOf = (one) => {
  const texture = settle(new DataTexture(one.rgba, one.width, one.height), one);
  texture.needsUpdate = true;
  return texture;
};

function whole(array, size) {
  const attribute = new BufferAttribute(array, size);
  attribute.gpuType = IntType;
  return attribute;
}

function geometryOf({ positions, normals, uvs, colors, indices, groups, skin, toon, sphere }) {
  const count = positions.length / 3;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new BufferAttribute(uvs[0] ?? new Float32Array(count * 2), 2));
  if (toon) geometry.setAttribute('normal', new BufferAttribute(normals, 3));
  else geometry.setAttribute('tint', new BufferAttribute(colors ?? new Uint8Array(count * 4).fill(255), 4, true));
  if (skin) {
    geometry.setAttribute('boneNumbers', whole(skin.indices, 4));
    geometry.setAttribute('boneWeights', new BufferAttribute(skin.weights, 4));
  }
  geometry.setIndex(new BufferAttribute(indices, 1));
  if (groups.length > 1) groups.forEach(({ start, count: size, material }) => geometry.addGroup(start, size, material));
  geometry.boundingSphere = new Sphere(new Vector3(...sphere), sphere[3]);
  return geometry;
}

const floatTable = (data, width, height) => {
  const table = new DataTexture(data, width, height, RGBAFormat, FloatType);
  table.needsUpdate = true;
  return table;
};

/** Places, normals and bones of the vertices, for the outline's shader to look up. */
function shapeOf({ positions, normals, skin }) {
  const parts = skin ? 4 : 2;
  const count = positions.length / 3;
  const height = Math.ceil((count * parts) / SHAPE_WIDTH);
  const data = new Float32Array(SHAPE_WIDTH * height * 4);
  for (let i = 0; i < count; i += 1) {
    const at = i * parts * 4;
    data.set(positions.subarray(i * 3, i * 3 + 3), at);
    data.set(normals.subarray(i * 3, i * 3 + 3), at + 4);
    if (!skin) continue;
    data.set(skin.indices.subarray(i * 4, i * 4 + 4), at + 8);
    data.set(skin.weights.subarray(i * 4, i * 4 + 4), at + 12);
  }
  return floatTable(data, SHAPE_WIDTH, height);
}

/** Two triangles for each side: the side from corner to corner, and the same pushed out. */
const RIBBONS = [0, 1, 2].flatMap((from) => {
  const to = (from + 1) % 3;
  return [from, to, to + 3, from, to + 3, from + 3];
});

/** The triangles of the outline as in `INK` of materials.mjs, or null if no material has one. */
function ribbonsOf({ indices, groups, materials, toon, sphere }, inks) {
  const lines = materials.map((one) => inks.find(({ name }) => name === toon.inks[one.toon?.ink]) ?? NO_INK);
  const drawn = groups.filter(({ material }) => lines[material].thickness > 0);
  const count = drawn.reduce((sum, group) => sum + group.count / 3, 0);
  if (!count) return null;
  const corners = new Uint16Array(count * 6 * 4);
  const ink = new Uint8Array(count * 6 * 4);
  const thickness = new Float32Array(count * 6);
  const order = new Uint32Array(count * RIBBONS.length);
  let triangle = 0;
  for (const { start, count: size, material } of drawn) {
    for (let i = start; i < start + size; i += 3, triangle += 1) {
      const first = triangle * 6;
      for (let corner = 0; corner < 6; corner += 1) {
        corners.set([indices[i], indices[i + 1], indices[i + 2], corner], (first + corner) * 4);
        ink.set(lines[material].color, (first + corner) * 4);
      }
      thickness.fill(lines[material].thickness, first, first + 6);
      RIBBONS.forEach((corner, k) => { order[triangle * RIBBONS.length + k] = first + corner; });
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('corners', whole(corners, 4));
  geometry.setAttribute('ink', new BufferAttribute(ink, 4, true));
  geometry.setAttribute('thickness', new BufferAttribute(thickness, 1));
  geometry.setIndex(new BufferAttribute(order, 1));
  geometry.boundingSphere = new Sphere(new Vector3(...sphere), sphere[3]);
  return geometry;
}

const joined = (Type, lists) => {
  const all = new Type(lists.reduce((sum, list) => sum + list.length, 0));
  let at = 0;
  for (const list of lists) {
    all.set(list, at);
    at += list.length;
  }
  return all;
};

/**
 * All pieces of a place as one mesh with one group for each material. The largest place has 111
 * pieces with 969 groups, but only 82 materials.
 */
function joinSectors({ sectors, materials, box }) {
  const lists = materials.map(() => []);
  let first = 0;
  for (const { positions, indices, groups } of sectors) {
    for (const { start, count, material } of groups) {
      lists[material].push(Uint32Array.from(indices.subarray(start, start + count), (vertex) => vertex + first));
    }
    first += positions.length / 3;
  }
  const groups = [];
  let start = 0;
  lists.forEach((list, material) => {
    const count = list.reduce((sum, { length }) => sum + length, 0);
    if (count) groups.push({ start, count, material });
    start += count;
  });
  const sizes = sectors.map(({ positions }) => positions.length / 3);
  const middle = [0, 1, 2].map((i) => (box[i] + box[i + 3]) / 2);
  return {
    positions: joined(Float32Array, sectors.map(({ positions }) => positions)),
    uvs: [joined(Float32Array, sectors.map(({ uvs }, i) => uvs[0] ?? new Float32Array(sizes[i] * 2)))],
    colors: joined(Uint8Array, sectors.map(({ colors }, i) => colors ?? new Uint8Array(sizes[i] * 4).fill(255))),
    indices: joined(Uint32Array, lists.flat()),
    groups,
    materials,
    skin: null,
    toon: null,
    sphere: [...middle, Math.hypot(...middle.map((n, i) => box[i + 3] - n))],
  };
}

/** The clumps in an order in which each comes after the one it hangs on (`clumplink`, 0x2a5130). */
function orderClumps(clumps) {
  const linkOf = (clump) => {
    // The note stands on a child of the first frame (0x2a5130 compares the two).
    const noted = clump.frames.find(({ parent, userData }) => parent === 0 && 'clumplink' in notesOf(userData));
    return noted ? Number(notesOf(noted.userData).clumplink) : null;
  };
  const list = clumps.map((clump) => {
    const link = linkOf(clump);
    const holder = clumps.find((other) => other !== clump && other.bones.some(({ id }) => id === link)) ?? null;
    return { clump, link, holder };
  });
  const done = [];
  const isDone = (clump) => done.some((one) => one.clump === clump);
  while (done.length < list.length) {
    const left = list.filter((one) => !done.includes(one));
    // If none is free they hang on each other, and the first one is cut loose.
    done.push(left.find(({ holder }) => !holder || isDone(holder)) ?? Object.assign(left[0], { holder: null }));
  }
  return done;
}

function axesOf(letters = '') {
  let axes = 0;
  for (const letter of letters) {
    if (!AXES[letter]) break; // 0x2a5130 stops there
    axes |= AXES[letter];
  }
  return axes;
}

const matrixOf = (m) => new Matrix4().set(
  m[0], m[3], m[6], m[9],
  m[1], m[4], m[7], m[10],
  m[2], m[5], m[8], m[11],
  0, 0, 0, 1,
);

/** What the notes of an atomic's frame say about drawing (0x2a53b0). */
function drawingOf(frame) {
  const { transparent, priorz, fog } = notesOf(frame.userData);
  const mode = Number.parseInt(transparent, 10);
  return {
    mode: mode > 0 && mode <= BLEND.invert ? mode : 0,
    sorted: mode > 0 || priorz !== undefined,
    priority: Number.parseInt(priorz, 10) || 0,
    foggy: Number.parseInt(fog, 10) !== 0,
  };
}

/** A place's own mesh: solid, in the fog, and never moved. */
const WORLD = { frame: -1, node: null, number: -1, skin: -1, mode: 0, sorted: false, priority: 0, foggy: true };

const sameNumbers = (a, b) => a.length === b.length && a.every((value, i) => value === b[i]);

export class ModelKit {
  #inks;
  #ramps = new Map(); // paint name -> path of its picture
  #loadPicture;
  #pictures = new Map(); // path -> { value: texture }
  #loading = 0;
  #disposed = false;
  #textures;
  #motions;

  /** All frames of all clumps, each after its parent: `{ parent, matrix, clump, bone, axes }`. */
  frames = [];
  /** `{ inverseBind, frames }`, with one frame number for each bone. */
  skins = [];
  /** How many bones the largest skin has. */
  boneCount = 0;
  /** The meshes: see `#addPart`. */
  parts = [];

  /**
   * `data` is what `readModel` gives. For characters also `inks` and `paints` as read, or null, and
   * `path`, the model's own, as the shading ramps lie in a folder of the same name. `picture(path)`
   * promises an image, or null if there is none.
   */
  constructor(data, { inks, paints, path = '', picture = loadPicture } = {}) {
    this.#inks = inks ?? [];
    this.#loadPicture = picture;
    for (const { name, texture } of paints ?? []) {
      if (texture) this.#ramps.set(name, `${path.replace(/\.rp2$/, '')}/${texture}.png`);
    }
    this.#textures = new Map(data.textures.map((one) => [one.name, this.#texture(one)]));
    this.#motions = new Map((data.uvAnimations ? readUvAnimations(data.uvAnimations) : []).map((one) => [one.name, one]));
    for (const world of data.worlds) if (world.sectors.length) this.#addPart(joinSectors(world), WORLD);
    const first = new Map(); // clump -> the number of its first frame
    for (const { clump, link, holder } of orderClumps(data.clumps)) {
      const on = holder ? first.get(holder) + holder.frames.findIndex(({ bone }) => bone === link) : -1;
      first.set(clump, this.frames.length);
      this.#addFrames(clump, on);
    }
    let number = 0; // meshes are counted in the order of the file (0x2a4f10)
    for (const clump of data.clumps) {
      for (const atomic of clump.atomics) {
        this.#addAtomic(clump, atomic, first.get(clump), number);
        number += 1;
      }
    }
  }

  /** A sign can occur in several models. Its name and UVs are the same in each. */
  #texture(one) {
    const address = translatedPicture(`3d/${one.name}`);
    if (!address) return textureOf(one);

    // Keep the texture object the materials refer to. The signs have finer lettering
    // than the originals, so filter the smaller copies when they are far away.
    const texture = settle(new Texture(), { ...one, filter: 'linearMipLinear' });
    this.#loading += 1;
    this.#loadPicture(address).catch(() => null).then((image) => {
      this.#loading -= 1;
      if (this.#disposed) {
        image?.close();
        return;
      }
      texture.image = image ?? new ImageData(new Uint8ClampedArray(one.rgba), one.width, one.height);
      texture.needsUpdate = true;
    });
    return texture;
  }

  /** False while shading ramps, faces or signs are on their way. */
  get ready() {
    return this.#loading === 0;
  }

  /** Everything `renderer.initTexture` can send ahead of time. */
  get textures() {
    const pictures = [...this.#pictures.values()].map(({ value }) => value);
    const shapes = this.parts.flatMap(({ shape }) => shape ?? []);
    return [...this.#textures.values(), ...shapes, ...pictures.filter((one) => one !== WHITE)];
  }

  figure() {
    return new Figure(this);
  }

  place() {
    return new PlaceFigure(this);
  }

  /** The texture of a picture file as a uniform. It is white until the picture has come. */
  picture(path, filter = 'linear') {
    let slot = this.#pictures.get(path);
    if (slot) return slot;
    slot = { value: WHITE };
    this.#pictures.set(path, slot);
    this.#loading += 1;
    this.#loadPicture(path).catch(() => null).then((image) => {
      this.#loading -= 1;
      if (this.#disposed) image?.close();
      if (!image || this.#disposed) return;
      slot.value = settle(new Texture(image), { filter, wrapU: 'clamp', wrapV: 'clamp' });
      slot.value.needsUpdate = true;
    });
    return slot;
  }

  /** Frees the graphics card. Figures made from this kit must be gone. */
  dispose() {
    this.#disposed = true;
    for (const texture of this.textures) {
      texture.image?.close?.();
      texture.dispose();
    }
    for (const { geometry, ribbons } of this.parts) {
      geometry.dispose();
      ribbons?.dispose();
    }
  }

  #addFrames(clump, holder) {
    const first = this.frames.length;
    const bones = new Map(clump.bones.map(({ id }, i) => [id, i]));
    for (const { parent, matrix, bone, userData } of clump.frames) {
      this.frames.push({
        parent: parent < 0 ? holder : first + parent,
        matrix: matrixOf(matrix),
        clump: clump.name,
        bone: bones.get(bone) ?? -1,
        axes: axesOf(notesOf(userData).billboard),
      });
    }
  }

  #addAtomic(clump, atomic, first, number) {
    const frame = clump.frames[atomic.frame];
    const mesh = clump.geometries[atomic.geometry];
    this.#addPart(mesh, {
      frame: first + atomic.frame,
      node: frame.bone,
      number,
      skin: mesh.skin ? this.#skinOf(clump, mesh.skin.inverseBind, first) : -1,
      ...drawingOf(frame),
    });
  }

  /** Meshes of one clump often share a skin. */
  #skinOf(clump, inverseBind, first) {
    const known = this.skins.findIndex((skin) => skin.clump === clump && sameNumbers(skin.inverseBind, inverseBind));
    if (known >= 0) return known;
    const frames = clump.bones.map(({ id }) => first + clump.frames.findIndex(({ bone }) => bone === id));
    this.boneCount = Math.max(this.boneCount, frames.length);
    return this.skins.push({ clump, inverseBind, frames }) - 1;
  }

  /**
   * `about`: `frame` holds the mesh, `node` is that frame's id, `number` counts the meshes, `skin`
   * is a number in `skins` or -1, and the rest is what `drawingOf` gives.
   */
  #addPart(mesh, about) {
    const toon = mesh.toon !== null;
    // A mesh with one group is drawn without a list of materials.
    const used = mesh.groups.length === 1 ? [mesh.materials[mesh.groups[0].material]] : mesh.materials;
    this.parts.push({
      ...about,
      toon,
      geometry: geometryOf(mesh),
      ribbons: toon ? ribbonsOf(mesh, this.#inks) : null,
      shape: toon ? shapeOf(mesh) : null,
      materials: used.map((one) => ({
        map: this.#textures.get(one.texture) ?? WHITE,
        ramp: toon ? this.#rampOf(one.toon?.paint ?? mesh.toon.paint) : null,
        color: one.color.map((value) => value / 255),
        motion: this.#motions.get(one.effect?.uvAnimations[0]) ?? null,
      })),
    });
  }

  /** No picture means no shading (0x1420a0). */
  #rampOf(paint) {
    const path = this.#ramps.get(paint);
    return path ? this.picture(path, 'nearest') : { value: WHITE };
  }
}
