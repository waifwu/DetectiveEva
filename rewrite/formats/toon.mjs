// RenderWare Toon: outlines ("inks") and shading bands ("paints").

import { CHUNK, Reader } from './chunks.mjs';
import { readString, samplerOf } from './texture.mjs';

const INKS = 0x56780001;
const INK = 0x12340002;
const PAINTS = 0xbcde0001;
const PAINT = 0x43210001;
const GEOMETRY = 0xabcd0002;
const MATERIAL = 0x67890002;
const NAME = 32;

function readMagic(reader, wanted) {
  const found = reader.u32();
  if (found !== wanted) throw new Error(`not a toon ${wanted.toString(16)} block: ${found.toString(16)}`);
}

/** Checked first, so that a damaged count can't ask for more than there is. */
function readList(reader, count, size, read) {
  if (count * size > reader.left) throw new Error(`damaged file: ${count} items in ${reader.left} bytes`);
  return Array.from({ length: count }, () => read(reader));
}

const readName = (reader) => reader.text(NAME);

/** The PS2 works with the two scales (0x17db20) but never draws with them. */
function readInk(reader) {
  const body = reader.expect(CHUNK.struct);
  readMagic(body, INK);
  return {
    name: readName(body),
    thickness: body.f32(),
    color: [...body.bytes(4)],
    nearScale: body.f32(),
    farScale: body.f32(),
  };
}

/** An `.ink` file (0x17c410). */
export function readInks(data) {
  const reader = Reader.over(data);
  const body = reader.expect(CHUNK.struct);
  readMagic(body, INKS);
  return readList(reader, body.u32(), 64, readInk);
}

function readPaint(reader) {
  const body = reader.expect(CHUNK.struct);
  readMagic(body, PAINT);
  const hasTexture = body.u32() === 1;
  const paint = { name: readName(body), texture: null, filter: 'none', wrapU: 'none', wrapV: 'none' };
  if (!hasTexture) return paint;
  const texture = body.expect(CHUNK.texture);
  const flags = texture.expect(CHUNK.struct).u32();
  return { ...paint, texture: readString(texture), ...samplerOf(flags) };
}

/**
 * A `.pnt` file (0x17d000). `texture` names a picture in the folder beside it, one row
 * from the unlit side to the lit one.
 */
export function readPaints(data) {
  const reader = Reader.over(data);
  const body = reader.expect(CHUNK.struct);
  readMagic(body, PAINTS);
  return readList(reader, body.u32(), 52, readPaint);
}

/** What a geometry keeps for its outlines (0x17e258). Its vertex numbers are the geometry's own. */
export function readToonGeometry(reader) {
  readMagic(reader, GEOMETRY);
  const vertexCount = reader.u32();
  const triangleCount = reader.u32();
  const triangles = reader.shorts(triangleCount * 3);
  const thickness = reader.floats(vertexCount);
  const edgeCount = reader.u32();
  const creaseCount = reader.u32();
  const edges = reader.shorts(edgeCount * 8);
  const triangleNormals = reader.floats(triangleCount * 3);
  const vertexNormals = reader.floats(vertexCount * 3);
  const inks = readList(reader, reader.u32(), NAME, readName);
  const edgeInks = reader.shorts(edgeCount);
  const paint = readName(reader);
  return {
    inks, paint, thickness, triangles, triangleNormals, vertexNormals, edges, edgeInks, creaseCount,
  };
}

/** The same for geometry stored in the PS2's own layout: only the names are left (0x17f9b8). */
export function readNativeToonGeometry(reader) {
  const body = reader.expect(CHUNK.struct);
  const inks = readList(body, body.u32(), NAME, readName);
  return { inks, paint: readName(body) };
}

/** A material's paint by name (null for the geometry's own) and ink, a number in the geometry's list (0x17ee60). */
export function readToonMaterial(reader) {
  readMagic(reader, MATERIAL);
  const hasPaint = reader.u32() !== 0;
  const name = readName(reader);
  return { paint: hasPaint ? name : null, ink: reader.u32() };
}
