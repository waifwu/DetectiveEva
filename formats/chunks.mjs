// RenderWare 3.7 files are chunks inside chunks: type, size and version, then the contents.

export const CHUNK = {
  struct: 0x01,
  string: 0x02,
  extension: 0x03,
  camera: 0x05,
  texture: 0x06,
  material: 0x07,
  materials: 0x08,
  atomicSector: 0x09,
  planeSector: 0x0a,
  world: 0x0b,
  frames: 0x0e,
  geometry: 0x0f,
  clump: 0x10,
  atomic: 0x14,
  nativeTexture: 0x15,
  textures: 0x16,
  geometries: 0x1a,
  animation: 0x1b,
  rightToRender: 0x1f,
  groupStart: 0x29,
  groupEnd: 0x2a,
  uvAnimations: 0x2b,
  skin: 0x116,
  hierarchy: 0x11e,
  userData: 0x11f,
  effects: 0x120,
  toon: 0x12e,
  uvAnimation: 0x135,
  splits: 0x50e,
  nativeMesh: 0x510,
};

const HEADER = 12;
const shiftJis = new TextDecoder('shift_jis');

/** Reads little-endian values in order. Going past the end throws. */
export class Reader {
  /** `data` is an ArrayBuffer or any view of one. */
  static over(data) {
    const view = ArrayBuffer.isView(data)
      ? new DataView(data.buffer, data.byteOffset, data.byteLength)
      : new DataView(data);
    return new Reader(view, 0, view.byteLength);
  }

  constructor(view, at, end) {
    this.view = view;
    this.at = at;
    this.end = end;
  }

  get left() {
    return this.end - this.at;
  }

  /** Steps over `size` bytes and returns where they start. */
  skip(size) {
    if (!(size >= 0 && size <= this.left)) {
      throw new Error(`damaged file: ${size} bytes wanted at ${this.at}, ${this.left} left`);
    }
    const start = this.at;
    this.at += size;
    return start;
  }

  u8() {
    return this.view.getUint8(this.skip(1));
  }

  u16() {
    return this.view.getUint16(this.skip(2), true);
  }

  u32() {
    return this.view.getUint32(this.skip(4), true);
  }

  i32() {
    return this.view.getInt32(this.skip(4), true);
  }

  f32() {
    return this.view.getFloat32(this.skip(4), true);
  }

  /** The next bytes, not copied. */
  bytes(count) {
    const start = this.skip(count);
    return new Uint8Array(this.view.buffer, this.view.byteOffset + start, count);
  }

  /** Copied, because typed arrays need a start that is a multiple of their item size. */
  #copy(count, Type) {
    const start = this.view.byteOffset + this.skip(count * Type.BYTES_PER_ELEMENT);
    return new Type(this.view.buffer.slice(start, start + count * Type.BYTES_PER_ELEMENT));
  }

  floats(count) {
    return this.#copy(count, Float32Array);
  }

  shorts(count) {
    return this.#copy(count, Uint16Array);
  }

  words(count) {
    return this.#copy(count, Uint32Array);
  }

  /** Text in a field of `size` bytes, up to its first zero. */
  text(size) {
    const bytes = this.bytes(size);
    const zero = bytes.indexOf(0);
    return shiftJis.decode(zero < 0 ? bytes : bytes.subarray(0, zero));
  }

  /** A reader for the next `size` bytes only. */
  part(size) {
    const start = this.skip(size);
    return new Reader(this.view, start, start + size);
  }

  /** The next chunk, or null at the end. `start` is where its header begins. */
  chunk() {
    if (this.left === 0) return null;
    const start = this.at;
    const type = this.u32();
    const size = this.u32();
    const version = this.u32();
    return { type, version, start, end: start + HEADER + size, body: this.part(size) };
  }

  * chunks() {
    for (let next = this.chunk(); next; next = this.chunk()) yield next;
  }

  /** The body of the next chunk, which has to be of this type. */
  expect(type) {
    const next = this.chunk();
    if (next?.type !== type) {
      throw new Error(`damaged file: chunk ${type.toString(16)} wanted, ${next ? next.type.toString(16) : 'nothing'} found`);
    }
    return next.body;
  }

  /** The chunks of the extension that comes next, by type. */
  extension() {
    return new Map([...this.expect(CHUNK.extension).chunks()].map(({ type, body }) => [type, body]));
  }
}
