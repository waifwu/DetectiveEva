// PS2 texture dictionaries (chunk 0x16) as plain RGBA pictures, first row at the top.

import { CHUNK } from './chunks.mjs';

// How the PS2 stores pixels (its "PSM" codes).
const RGBA32 = 0x00;
const RGB24 = 0x01;
const RGBA16 = 0x02;
const RGBA16S = 0x0a;
const INDEX8 = 0x13;
const INDEX4 = 0x14;

const BITS = { [RGBA32]: 32, [RGB24]: 24, [RGBA16]: 16, [RGBA16S]: 16, [INDEX8]: 8, [INDEX4]: 4 };

const PACKETS = 0x20000; // raster flag: the pixels come as upload packets, with a header before each part
const PACKET_HEADER = 80;
const BIGGEST = 1024; // the PS2 can't draw from anything larger

const FILTERS = ['none', 'nearest', 'linear', 'mipNearest', 'mipLinear', 'linearMipNearest', 'linearMipLinear'];
const WRAPS = ['none', 'repeat', 'mirror', 'clamp', 'border'];

/** `linear`, `repeat`, `repeat` and so on. A missing second direction follows the first (0x2107f8). */
export function samplerOf(flags) {
  const u = (flags >> 8) & 15;
  const v = (flags >> 12) & 15 || u;
  return { filter: FILTERS[flags & 255] ?? 'none', wrapU: WRAPS[u] ?? 'none', wrapV: WRAPS[v] ?? 'none' };
}

/** 0x80 is opaque on the PS2. */
const alphaOf = (value) => Math.min(255, Math.round((value * 255) / 128));
const fiveBits = (value) => (value << 3) | (value >> 2);

/** Full or packed colours to RGBA. */
function readColors(bytes, count, format) {
  const out = new Uint8Array(count * 4);
  const step = BITS[format] / 8;
  for (let i = 0; i < count; i += 1) {
    const from = i * step;
    if (step === 2) {
      const value = bytes[from] | (bytes[from + 1] << 8);
      out[i * 4] = fiveBits(value & 31);
      out[i * 4 + 1] = fiveBits((value >> 5) & 31);
      out[i * 4 + 2] = fiveBits((value >> 10) & 31);
      out[i * 4 + 3] = value & 0x8000 ? 255 : 0;
    } else {
      out[i * 4] = bytes[from];
      out[i * 4 + 1] = bytes[from + 1];
      out[i * 4 + 2] = bytes[from + 2];
      out[i * 4 + 3] = step === 4 ? alphaOf(bytes[from + 3]) : 255;
    }
  }
  return out;
}

/** The 32-bit word that holds pixel (x, y) of an 8x8 block: rows of two go 0 1 4 5 8 9 12 13 and 2 3 6 7 10 11 14 15. */
const wordAt = (x, y) => ((y >> 1) << 4) | ((x >> 1) << 2) | ((y & 1) << 1) | (x & 1);

/**
 * Where the pixels of a block are in the upload, by `y * width + x`: the row in the block, the byte in that row, and
 * the bit it starts at.
 */
function readingOrder(bits) {
  const wide = bits === 4; // these blocks are 32x16 pixels, uploaded as 16x8
  const width = wide ? 32 : 16;
  const lanes = 32 / bits;
  const order = { width, rows: new Uint8Array(width * 16), places: new Uint8Array(width * 16), shifts: new Uint8Array(width * 16) };
  // Where each 32-bit word of a block sits in the upload.
  const words = [];
  for (let y = 0; y < 8; y += 1) for (let x = 0; x < 8; x += 1) words[wordAt(x, y)] = { x, y };
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const lower = (y >> 1) & 1;
      const swap = (lower ^ ((y >> 2) & 1)) * 4;
      const lane = ((x >> 3) * 2 + lower) % lanes;
      const word = words[wordAt((x & 7) ^ swap, ((y >> 2) << 1) | (y & 1))];
      const i = y * width + x;
      order.rows[i] = word.y;
      order.places[i] = wide ? (word.x + (lane >> 2) * 8) * 2 + ((lane >> 1) & 1) : word.x * 4 + lane;
      order.shifts[i] = wide ? (lane & 1) * 4 : 0;
    }
  }
  return order;
}
const ORDERS = { 4: readingOrder(4), 8: readingOrder(8) };

/**
 * Palette pictures are uploaded as if they were half as wide and half as high with
 * bigger pixels: 32-bit ones for 8-bit pictures, 16-bit ones for 4-bit pictures.
 * Both are cut into 256-byte blocks that sit in the same place, so only the order
 * inside a block has to be undone.
 */
function unswizzle(bytes, width, height, bits) {
  const out = new Uint8Array(width * height);
  const { width: blockWidth, rows, places, shifts } = ORDERS[bits];
  const mask = (1 << bits) - 1;
  const pitch = (width * bits) / 4; // bytes in a row of the upload
  for (let y = 0; y < height; y += 1) {
    const top = (y >> 4) * 8;
    for (let x = 0; x < width; x += 1) {
      const i = (y & 15) * blockWidth + (x % blockWidth);
      const block = Math.floor(x / blockWidth) * 32;
      out[y * width + x] = (bytes[(top + rows[i]) * pitch + block + places[i]] >> shifts[i]) & mask;
    }
  }
  return out;
}

/** One palette number per pixel, from a picture stored in reading order. */
function readIndexes(bytes, count, bits) {
  if (bits === 8) return bytes;
  return Uint8Array.from({ length: count }, (_, i) => (bytes[i >> 1] >> ((i & 1) * 4)) & 15);
}

/** Colours 8 to 15 and 16 to 23 of every 32 have changed places. */
const paletteSlot = (i) => ((i & 0x18) === 0x08 || (i & 0x18) === 0x10 ? i ^ 0x18 : i);

/** `none` if every pixel is opaque, `mask` if each is opaque or invisible, else `blend`. */
function alphaKind(rgba) {
  let kind = 'none';
  for (let i = 3; i < rgba.length; i += 4) {
    if (rgba[i] !== 255) {
      if (rgba[i] !== 0) return 'blend';
      kind = 'mask';
    }
  }
  return kind;
}

/** The size the upload packet states, checked against the bytes that follow it. */
function readPacketSize(reader) {
  const header = reader.words(PACKET_HEADER / 4);
  if (header[10] !== 0x52) throw new Error('damaged texture: no upload size');
  return { width: header[8], height: header[9] };
}

function readPixels(header, pixels, palette) {
  const { width, height, format, packets } = header;
  const bits = BITS[format];
  const count = width * height;
  const upload = packets ? readPacketSize(pixels) : { width, height };
  const bytes = pixels.bytes(Math.ceil((count * bits) / 8));
  if (bits > 8) return readColors(bytes, count, format);

  const swizzled = upload.width * 2 === width;
  if (swizzled ? width % (bits === 4 ? 32 : 16) || height % 16 : upload.width !== width) {
    throw new Error(`damaged texture: ${width}x${height} uploaded as ${upload.width}x${upload.height}`);
  }
  const indexes = swizzled ? unswizzle(bytes, width, height, bits) : readIndexes(bytes, count, bits);
  if (packets) palette.skip(PACKET_HEADER);
  const size = 1 << bits;
  const colors = readColors(palette.bytes((size * BITS[header.paletteFormat]) / 8), size, header.paletteFormat);
  // Whole colours at once, or large pictures take long.
  const stored = new Uint32Array(colors.buffer);
  const inOrder = bits === 8 ? stored.map((_, i) => stored[paletteSlot(i)]) : stored;
  const rgba = new Uint32Array(count);
  for (let i = 0; i < count; i += 1) rgba[i] = inOrder[indexes[i]];
  return new Uint8Array(rgba.buffer);
}

function readHeader(reader) {
  const [width, height, , flags, tex0Low, tex0High] = reader.words(6);
  reader.skip(24); // the PS2's own settings for smaller copies, worked out from the sizes
  const [pixelSize, paletteSize] = reader.words(4);
  const format = (tex0Low >>> 20) & 63;
  const paletteFormat = (tex0High >>> 19) & 15;
  if (!width || !height || width > BIGGEST || height > BIGGEST) throw new Error(`damaged texture: ${width}x${height}`);
  if (!BITS[format] || !(BITS[paletteFormat] >= 16)) throw new Error(`unknown texture format ${format}, ${paletteFormat}`);
  return { width, height, format, paletteFormat, packets: (flags & PACKETS) !== 0, pixelSize, paletteSize };
}

function readTexture(reader) {
  const start = reader.expect(CHUNK.struct);
  if (start.text(4) !== 'PS2') throw new Error('not a PS2 texture');
  const sampler = samplerOf(start.u32());
  const name = readString(reader);
  reader.expect(CHUNK.string); // the separate mask picture's name, never used
  const parts = reader.expect(CHUNK.struct);
  const header = readHeader(parts.expect(CHUNK.struct));
  const data = parts.expect(CHUNK.struct);
  const pixels = data.part(header.pixelSize);
  const rgba = readPixels(header, pixels, data.part(header.paletteSize));
  return { name, width: header.width, height: header.height, rgba, alpha: alphaKind(rgba), ...sampler };
}

export function readString(reader) {
  const body = reader.expect(CHUNK.string);
  return body.text(body.left);
}

/** Every texture of a dictionary, given its contents. Smaller copies (mipmaps) are left out. */
export function readTextures(reader) {
  const count = reader.expect(CHUNK.struct).u16();
  const textures = [];
  for (let i = 0; i < count; i += 1) textures.push(readTexture(reader.expect(CHUNK.nativeTexture)));
  return textures;
}
