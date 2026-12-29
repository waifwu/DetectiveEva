// Vertices and triangles, from the plain layout and from PS2 "native" packets.

import { CHUNK, Reader } from './chunks.mjs';

/** Bits of a geometry's or world's `flags`. */
export const GEOMETRY = {
  strip: 0x01,
  positions: 0x02,
  textured: 0x04,
  colors: 0x08,
  normals: 0x10,
  lit: 0x20,
  tinted: 0x40, // the material colour counts
  textured2: 0x80,
  native: 0x01000000,
};

/** How many texture coordinate sets a geometry with these flags has. */
export function uvSetCount(flags) {
  const count = (flags >> 16) & 0xff;
  if (count) return count;
  if (flags & GEOMETRY.textured2) return 2;
  return flags & GEOMETRY.textured ? 1 : 0;
}

/** Signed bytes, 127 being 1, to unit length. `step` is 4 where every fourth byte is unused. */
export function readPackedNormals(bytes, count, step) {
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const [x, y, z] = [0, 1, 2].map((k) => (bytes[i * step + k] << 24) >> 24);
    const length = Math.hypot(x, y, z) || 1;
    out.set([x / length, y / length, z / length], i * 3);
  }
  return out;
}

/** The splits: which run of vertices is drawn with which material. Native ones have no `indices`. */
export function readSplits(reader, native) {
  const strip = (reader.u32() & 1) !== 0;
  const count = reader.u32();
  reader.skip(4); // all indices together
  const splits = [];
  for (let i = 0; i < count; i += 1) {
    const size = reader.u32();
    const material = reader.u32();
    splits.push({ strip, size, material, indices: native ? null : reader.words(size) });
  }
  return splits;
}

/**
 * Turns the splits into one triangle list. In a strip every other triangle is
 * wound the other way, and triangles that use a vertex twice only join strips.
 */
export function buildTriangles(splits, vertexCount) {
  const indices = [];
  const groups = [];
  for (const { strip, indices: run, material } of splits) {
    const start = indices.length;
    for (let i = 0; i + 2 < run.length; i += strip ? 1 : 3) {
      const odd = strip && i % 2 === 1;
      const a = run[odd ? i + 1 : i];
      const b = run[odd ? i : i + 1];
      const c = run[i + 2];
      if (a >= vertexCount || b >= vertexCount || c >= vertexCount) throw new Error('damaged mesh: no such vertex');
      if (a !== b && b !== c && a !== c) indices.push(a, b, c);
    }
    groups.push({ start, count: indices.length - start, material });
  }
  const Type = vertexCount > 0xffff ? Uint32Array : Uint16Array;
  return { indices: Type.from(indices), groups };
}

/**
 * Four bone numbers and weights for each vertex, and the bones' inverse bind matrices.
 * Native meshes have had their numbers and weights read already.
 */
export function readSkin(reader, vertexCount, nativeWeights) {
  const body = nativeWeights ? readNativeBody(reader) : reader;
  const boneCount = body.u8();
  const usedCount = body.u8();
  body.skip(2); // most weights on one vertex, and a gap
  body.skip(usedCount); // which bones have vertices
  const weights = nativeWeights
    ?? { indices: body.bytes(vertexCount * 4).slice(), weights: body.floats(vertexCount * 4) };
  const inverseBind = body.floats(boneCount * 16);
  // The fourth column holds leftovers.
  for (let i = 0; i < inverseBind.length; i += 4) inverseBind[i + 3] = i % 16 === 12 ? 1 : 0;
  // What follows cuts skins of over 64 bones into parts for the PS2. The numbers above are not cut (0x17bb40).
  return { ...weights, inverseBind };
}

function readNativeBody(reader) {
  const body = reader.expect(CHUNK.struct);
  if (body.u32() !== 4) throw new Error('not PS2 geometry');
  return body;
}

// The PS2 gets its vertices as a chain of transfers ("DMA tags") with unpack commands ("VIF codes") inside.
const TAG_NEXT = 1; // data follows, then the next tag
const TAG_REF = 3; // data is elsewhere
const TAG_END = 6; // data follows, and that was all

const SLOT_SIZE = { 0: 12, 1: 8, 2: 4, 3: 3, 4: 16 }; // position, uv, colour, normal, weights
const SLOT_CODE = { 0: 0x68, 1: 0x64, 2: 0x6e, 3: 0x6a, 4: 0x6c };

/** Finds the parts of one batch in the packets: a map from slot to its bytes. */
class Batches {
  #parts = new Map();

  constructor(reader) {
    this.reader = reader;
    this.start = reader.at;
    this.list = [];
  }

  read() {
    for (;;) {
      const [tag, address, ...codes] = this.reader.words(4);
      const size = (tag & 0xffff) * 16;
      const kind = (tag >>> 28) & 7;
      if (kind === TAG_REF) {
        const elsewhere = new Reader(this.reader.view, this.start, this.reader.end);
        elsewhere.skip(address * 16);
        this.#unpack(codes[1], elsewhere.part(size));
      } else if (kind === TAG_NEXT || kind === TAG_END) {
        const data = this.reader.part(size);
        for (const code of codes) this.#run(code, data);
        while (data.left) this.#run(data.u32(), data);
        if (kind === TAG_END) return this.list; // leftovers may follow
      } else {
        throw new Error(`damaged mesh: transfer kind ${kind}`);
      }
    }
  }

  #run(code, data) {
    const command = (code >>> 24) & 0x7f;
    if (command >= 0x60) {
      this.#unpack(code, data);
      data.skip(-(data.at - this.start) & 3);
    } else if (command === 0x14 || command === 0x15 || command === 0x17) {
      this.#finish(); // "run the program": the batch is complete
    } else if (command > 0x17) {
      throw new Error(`damaged mesh: command ${command.toString(16)}`);
    }
  }

  #unpack(code, reader) {
    const slot = code & 0x3ff;
    const count = (code >>> 16) & 0xff || 256;
    if (((code >>> 24) & 0x6f) !== SLOT_CODE[slot]) throw new Error(`damaged mesh: unpack ${code.toString(16)}`);
    this.#parts.set(slot, { count, bytes: reader.bytes(count * SLOT_SIZE[slot]) });
  }

  #finish() {
    const count = this.#parts.get(0)?.count;
    if (!count || [...this.#parts.values()].some((part) => part.count !== count)) {
      throw new Error('damaged mesh: uneven batch');
    }
    this.list.push({ count, parts: this.#parts });
    this.#parts = new Map();
  }
}

/** Collects vertices, giving the same number to equal ones. */
class Vertices {
  #known = new Map();
  #letters; // two bytes of a vertex in each
  #row;

  constructor(slots) {
    this.slots = slots;
    this.stride = slots.reduce((sum, slot) => sum + SLOT_SIZE[slot], 0);
    this.stores = slots.map(() => []);
    this.count = 0;
    this.#letters = new Uint16Array(Math.ceil(this.stride / 2));
    this.#row = new Uint8Array(this.#letters.buffer);
  }

  add({ parts }, at) {
    let end = 0;
    for (const slot of this.slots) {
      const { bytes } = parts.get(slot);
      const size = SLOT_SIZE[slot];
      for (let i = 0; i < size; i += 1) this.#row[end + i] = bytes[at * size + i];
      end += size;
    }
    const key = String.fromCharCode(...this.#letters);
    let number = this.#known.get(key);
    if (number === undefined) {
      number = this.count;
      this.count += 1;
      this.#known.set(key, number);
      this.slots.forEach((slot, i) => {
        const size = SLOT_SIZE[slot];
        this.stores[i].push(parts.get(slot).bytes.subarray(at * size, (at + 1) * size));
      });
    }
    return number;
  }

  /** All bytes of one slot in vertex order, or null. */
  bytes(slot) {
    const i = this.slots.indexOf(slot);
    if (i < 0) return null;
    const out = new Uint8Array(this.count * SLOT_SIZE[slot]);
    this.stores[i].forEach((piece, n) => out.set(piece, n * SLOT_SIZE[slot]));
    return out;
  }

  floats(slot) {
    const bytes = this.bytes(slot);
    return bytes && new Float32Array(bytes.buffer);
  }
}

/** Each weight carries its bone in the ten lowest bits: (bone + 1) * 4, or 0 for none (0x17bb40). */
function splitWeights(bytes) {
  const packed = new Uint32Array(bytes.buffer);
  const weights = new Float32Array(packed.map((value) => value & ~0x3ff).buffer);
  const indices = Uint8Array.from(packed, (value) => Math.max(0, ((value & 0x3ff) >> 2) - 1));
  return { indices, weights };
}

/** Leftover memory fills the slots that the flags don't mention, NaN included. */
function usedSlots(batch, flags) {
  const used = { 0: true, 1: uvSetCount(flags) > 0, 2: flags & GEOMETRY.colors, 3: flags & GEOMETRY.normals, 4: true };
  return [...batch.parts.keys()].filter((slot) => used[slot]).sort();
}

/** Reads the packets of a native mesh and fills in the splits' indices. */
export function readNativeMesh(reader, splits, flags) {
  const body = readNativeBody(reader);
  let vertices = null;
  for (const split of splits) {
    const size = body.u32();
    body.skip(4); // 1 if nothing is stored elsewhere
    const batches = new Batches(body.part(size)).read();
    const run = [];
    batches.forEach((batch, n) => {
      vertices ??= new Vertices(usedSlots(batch, flags));
      if (vertices.slots.some((slot) => !batch.parts.has(slot))) throw new Error('damaged mesh: uneven batches');
      // Every batch but the first repeats the last two vertices, to carry the strip on.
      const first = n && split.strip ? 2 : 0;
      for (let i = 0; i < batch.count; i += 1) {
        const number = vertices.add(batch, i);
        if (i >= first) run.push(number);
        else if (run.at(i - 2) !== number) throw new Error('damaged mesh: broken strip');
      }
    });
    if (run.length !== split.size) throw new Error(`damaged mesh: ${run.length} of ${split.size} vertices`);
    split.indices = run;
  }
  if (!vertices) return { positions: new Float32Array(0), normals: null, uvs: [], colors: null, weights: null };
  const normals = vertices.bytes(3);
  const uv = vertices.floats(1);
  const weights = vertices.bytes(4);
  return {
    positions: vertices.floats(0),
    normals: normals && readPackedNormals(normals, vertices.count, 3),
    uvs: uv ? [uv] : [],
    colors: vertices.bytes(2),
    weights: weights && splitWeights(weights),
  };
}
