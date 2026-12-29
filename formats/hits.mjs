// Collision shapes (*.hat): a tree of nodes with spheres and boxes, and the ground under a point.
import { Reader } from './chunks.mjs';

const MAGIC = 0x68617430; // '0tah'
const VERSION = 3;
const HEADER = 0x20;
const RECORD = 0x20; // of a node and of a shape
const ZONES = 0x18; // where the header says where the zones are
const ZONE = 16; // bytes of one, the second half always 0
const NONE = 0xffff;

/** What a shape is for: the bits of `mask`. */
export const HIT = { wall: 0x100, ground: 0x200, railZone: 0x1000, cameraWall: 0x2000, water: 0x4000, building: 0x8000 };

/** How far above a character's feet the search for the ground starts. */
const LOOK_FROM = 50;
/** Characters stand this far above the ground, and fall when they are 1 more above it. */
const LIFT = 2;
const FALL_AT = 1;

const ALL = 0xffff;

const FRAME = 1 / 60;
const GRAVITY = 9.80665; // m/s^2, with 100 units to a metre

const triple = (reader) => [reader.f32(), reader.f32(), reader.f32()];

function readNode(reader) {
  const bone = reader.i32();
  const mask = reader.u16();
  const treeMask = reader.u16();
  const firstChild = reader.u16();
  const firstShape = reader.u16();
  const zone = reader.u16();
  const last = (reader.u8() & 1) !== 0;
  reader.skip(1);
  return { bone, mask, treeMask, firstChild, firstShape, zone, last, center: triple(reader), radius: reader.f32() };
}

/** What a node says about the camera: the number of its rail, from 1, and how long the way there takes (0x2e37c0). */
function readZone(reader, start, index) {
  if (index === NONE) return null;
  const at = start + index * ZONE;
  if (start < HEADER || at + ZONE > reader.end) throw new Error('damaged hit file: a zone is outside');
  const record = new Reader(reader.view, at, at + ZONE);
  return { rail: record.i32(), time: record.f32() };
}

function readShape(reader) {
  const center = triple(reader);
  const radius = reader.f32();
  const half = triple(reader);
  const type = reader.u8();
  const flags = reader.u8();
  const id = reader.u16();
  if (type > 1) throw new Error(`damaged hit file: shape type ${type}`);
  return { box: type === 1, center, radius, half, id, last: (flags & 1) !== 0, skipped: (flags & 2) !== 0 };
}

function readTable(reader, start, count, read) {
  if (start < HEADER || start + count * RECORD > reader.end) throw new Error('damaged hit file: a table is outside');
  const table = new Reader(reader.view, start, start + count * RECORD);
  return Array.from({ length: count }, () => read(table));
}

/** The records from `first` up to the one marked as the last. */
function run(records, first) {
  if (first === NONE) return [];
  const found = [];
  for (let i = first; ; i++) {
    if (i >= records.length) throw new Error('damaged hit file: a list does not end');
    found.push(records[i]);
    if (records[i].last) return found;
  }
}

/**
 * The tree of a .hat file: `{ nodes, roots }`. A node has `bone` (the HAnim id it moves with, or -1),
 * `mask`, `treeMask` (with its children's bits), `shapes`, `children` and `zone`, which is mostly null.
 */
export function readHits(data) {
  const reader = Reader.over(data);
  if (reader.u32() !== MAGIC || reader.u32() !== VERSION) throw new Error('not a hit file');
  const nodeCount = reader.u32();
  const shapeCount = reader.u32();
  const nodes = readTable(reader, reader.u32(), nodeCount, readNode);
  const shapes = readTable(reader, reader.u32(), shapeCount, readShape);
  const zones = new Reader(reader.view, ZONES, HEADER).u32();
  nodes.forEach((node, i) => {
    node.zone = readZone(reader, zones, node.zone);
    if (node.firstChild !== NONE && node.firstChild <= i) throw new Error('damaged hit file: a loop');
    node.children = run(nodes, node.firstChild);
    node.shapes = run(shapes, node.firstShape);
  });
  return { nodes, roots: nodeCount > 0 ? run(nodes, 0) : [] };
}

/** Where a ray enters a sphere, or null. It starts inside at 0. `way` has the length 1. */
function enterSphere({ center, radius }, from, way) {
  const away = from.map((part, i) => part - center[i]);
  const outside = away.reduce((sum, part) => sum + part * part, 0) - radius * radius;
  if (outside <= 0) return 0;
  const b = away.reduce((sum, part, i) => sum + part * way[i], 0);
  const inner = b * b - outside;
  return b > 0 || inner < 0 ? null : Math.max(-b - Math.sqrt(inner), 0);
}

function enterBox({ center, half }, from, way) {
  let near = 0;
  let far = Infinity;
  for (let i = 0; i < 3; i++) {
    const at = from[i] - center[i];
    if (Math.abs(way[i]) < 1e-4) {
      if (Math.abs(at) > half[i]) return null;
      continue;
    }
    const one = (-half[i] - at) / way[i];
    const other = (half[i] - at) / way[i];
    near = Math.max(near, Math.min(one, other));
    far = Math.min(far, Math.max(one, other));
  }
  return near <= far ? near : null;
}

/** A point or a direction in the space of a frame. Its axes needn't have the length 1: those of map 2 are a little shorter. */
function intoFrame(matrix, [x, y, z], isPoint) {
  const [a, b, c] = isPoint ? [x - matrix[12], y - matrix[13], z - matrix[14]] : [x, y, z];
  const along = (axis) => {
    const [i, j, k] = [matrix[axis], matrix[axis + 1], matrix[axis + 2]];
    return (a * i + b * j + c * k) / (i * i + j * j + k * k);
  };
  return [along(0), along(4), along(8)];
}

/**
 * The distance to the nearest shape with one of the bits of `mask`, or null. `frames(id)` gives the
 * matrix (as in three.js) of the frame with that HAnim id. Shapes whose frame is not known are left out.
 */
export function castRay(hits, from, way, mask, frames = null) {
  let nearest = null;
  const visit = (node) => {
    if ((node.treeMask & mask) === 0) return;
    if ((node.mask & mask) !== 0 && node.shapes.length > 0) {
      const frame = node.bone >= 0 ? frames?.(node.bone) : null;
      if (node.bone >= 0 && !frame) return node.children.forEach(visit);
      const start = frame ? intoFrame(frame, from, true) : from;
      const ahead = frame ? intoFrame(frame, way, false) : way;
      for (const shape of node.shapes) {
        if (shape.skipped) continue;
        const distance = shape.box ? enterBox(shape, start, ahead) : enterSphere(shape, start, ahead);
        if (distance !== null && (nearest === null || distance < nearest)) nearest = distance;
      }
    }
    node.children.forEach(visit);
  };
  hits?.roots.forEach(visit);
  return nearest;
}

/**
 * The first thing that `visit(shape, matrix, node)` finds among the shapes for `mask`, in the order of the file.
 * It doesn't go into nodes that `enters(node, matrix)` turns down.
 */
function search(nodes, mask, frames, visit, enters = () => true) {
  for (const node of nodes) {
    if ((node.treeMask & mask) === 0) continue;
    const matrix = node.bone >= 0 ? frames?.(node.bone) : null;
    if (!enters(node, matrix)) continue;
    const shapes = (node.mask & mask) !== 0 && (matrix || node.bone < 0) ? node.shapes : [];
    for (const shape of shapes) {
      const found = shape.skipped ? null : visit(shape, matrix, node);
      if (found) return found;
    }
    const below = search(node.children, mask, frames, visit, enters);
    if (below) return below;
  }
  return null;
}

function outOfFrame(matrix, [x, y, z]) {
  const along = (i) => matrix[i] * x + matrix[4 + i] * y + matrix[8 + i] * z + matrix[12 + i];
  return [along(0), along(1), along(2)];
}

/** The smallest ball around two balls. */
function around(a, b) {
  const way = b.center.map((part, i) => part - a.center[i]);
  const apart = Math.hypot(...way);
  if (apart <= Math.abs(a.radius - b.radius)) return a.radius < b.radius ? b : a;
  const radius = (a.radius + apart + b.radius) / 2;
  return { center: a.center.map((part, i) => part + (way[i] / apart) * (radius - a.radius)), radius };
}

/**
 * Works out the balls of the groups from what is in them. The original does this once, when a place is made and before
 * its clips move the frames (0x295790), and never again. It matters because of the mistake in `meetsBall`.
 */
export function gatherBalls(nodes, frames = null) {
  return nodes.map((node) => {
    const matrix = node.bone >= 0 ? frames?.(node.bone) : null;
    if (matrix) return { center: outOfFrame(matrix, node.center), radius: node.radius };
    if (node.children.length > 0) Object.assign(node, gatherBalls(node.children, frames));
    return { center: node.center, radius: node.radius };
  }).reduce(around);
}

/**
 * The nodes that a body looks into when it feels for the walls of a place, all of it being in that ball: none on a
 * branch whose own ball it doesn't touch (0x295aa0). Where a wall has moved since `gatherBalls`, its ends can lie outside.
 */
export function nodesNear(nodes, ball, near = []) {
  const [x, y, z] = ball.center;
  for (const node of nodes) {
    const [u, v, w] = node.center;
    if (!(node.bone >= 0 || Math.hypot(u - x, v - y, w - z) < node.radius + ball.radius)) continue;
    near.push(node);
    nodesNear(node.children, ball, near);
  }
  return near;
}

/**
 * Whether a ray meets the ball around a node, with the mistake of the original: it adds y * z where it should add z
 * (0x296850). So a ray misses many things that it doesn't start in the ball of, and level ones along z all of them.
 */
function meetsBall({ center, radius }, matrix, from, way) {
  const at = matrix ? outOfFrame(matrix, center) : center;
  const away = from.map((part, i) => part - at[i]);
  const outside = away.reduce((sum, part) => sum + part * part, 0) - radius * radius;
  if (outside <= 0) return true;
  const [a, b, c] = away.map((part, i) => part * way[i]);
  const along = a + b + b * c;
  return along <= 0 && along * along >= outside;
}

/** How far along its way a ray leaves a shape that it meets. */
function leave({ box, center, half, radius }, from, way) {
  const away = from.map((part, i) => part - center[i]);
  if (box) return Math.min(...way.map((part, i) => (Math.abs(part) < 1e-4 ? Infinity : (half[i] - Math.sign(part) * away[i]) / Math.abs(part))));
  const b = away.reduce((sum, part, i) => sum + part * way[i], 0);
  return Math.sqrt(b * b - away.reduce((sum, part) => sum + part * part, 0) + radius * radius) - b;
}

/** The distances to where a ray enters and leaves a shape, or null. */
function through(shape, matrix, from, way) {
  const start = matrix ? intoFrame(matrix, from, true) : from;
  const ahead = matrix ? intoFrame(matrix, way, false) : way;
  const near = shape.box ? enterBox(shape, start, ahead) : enterSphere(shape, start, ahead);
  return near === null ? null : { near, far: leave(shape, start, ahead) };
}

/**
 * The first shape that a ray meets, which needn't be the nearest one: `{ near, far }`, the distances to where it
 * comes in and goes out, or null. `near` is 0 if it starts inside. `wanted` can turn one down (0x2966b0).
 */
export function pierce(hits, from, way, mask, frames = null, wanted = () => true) {
  return search(hits?.roots ?? [], mask, frames, (shape, matrix) => {
    const hit = through(shape, matrix, from, way);
    return hit && wanted(hit) ? hit : null;
  }, (node, matrix) => meetsBall(node, matrix, from, way));
}

/** The first test of the original for a ray at a box: no axis and no side of the box may lie between them (0x296c10). */
function meetsBox({ center, half }, from, way) {
  const at = from.map((part, i) => part - center[i]);
  if (at.some((part, i) => Math.abs(part) > half[i] && part * way[i] >= 0)) return false;
  return [[1, 2], [2, 0], [0, 1]].every(([j, k]) => (
    Math.abs(way[j] * at[k] - way[k] * at[j]) <= half[j] * Math.abs(way[k]) + half[k] * Math.abs(way[j])));
}

/**
 * As `pierce`, but it also finds a ray that runs along the edge of a box, as far as the original does: only the first
 * of its two tests may let it through, and then its distances are 0, from wherever it comes (0x2966b0, 0x297380). It
 * is a matter of rounding which ones these are, there as here.
 */
export function pierceEdges(hits, from, way, mask, frames = null) {
  return search(hits?.roots ?? [], mask, frames, (shape, matrix) => {
    const hit = through(shape, matrix, from, way);
    if (hit || !shape.box) return hit;
    const [start, ahead] = matrix ? [intoFrame(matrix, from, true), intoFrame(matrix, way, false)] : [from, way];
    return meetsBox(shape, start, ahead) ? { near: 0, far: 0 } : null;
  }, (node, matrix) => meetsBall(node, matrix, from, way));
}

/** The first node with a shape around a point, or null (0x296df0). */
export function nodeAround(hits, point, mask, frames = null) {
  return search(hits?.roots ?? [], mask, frames, (shape, matrix, node) => {
    const away = (matrix ? intoFrame(matrix, point, true) : point).map((part, i) => part - shape.center[i]);
    const inside = shape.box ? away.every((part, i) => Math.abs(part) <= shape.half[i]) : Math.hypot(...away) < shape.radius;
    return inside ? node : null;
  });
}

/**
 * The height of the ground under a point, as the original finds it: the first ground shape below
 * a start 50 units above the point, and never lower than `floor` (0, or -1000000 on map 7).
 * `hits` can be null for a map without a file. Only map 1 has ground that hangs on a frame (505),
 * so it needs `frames`: see `castRay`.
 */
export function groundHeight(hits, x, y, z, { floor = 0, frames = null } = {}) {
  const top = y + LOOK_FROM;
  const ground = search(hits?.roots ?? [], HIT.ground, frames, (shape, matrix) => through(shape, matrix, [x, top, z], [0, -1, 0]));
  return ground ? Math.max(top - ground.near, floor) : floor;
}

/**
 * Puts a character on the ground, or lets it start to fall. `body` is `{ y, speed, falling }`,
 * with the speed upwards in metres a second. Returns the speed of a landing, or 0.
 */
export function settle(body, ground) {
  const stand = ground + LIFT;
  if (body.y > stand + FALL_AT) {
    body.falling = true;
    return 0;
  }
  const landing = body.falling ? -body.speed : 0;
  body.y = stand;
  body.speed = 0;
  body.falling = false;
  return landing;
}

/** `frames` sixtieths of a second of falling. The original's air drag is too small to see. */
export function fall(body, frames = 1) {
  if (!body.falling) return;
  body.speed -= GRAVITY * FRAME * frames;
  body.y += body.speed * FRAME * frames * 100;
}

const SLACK = 0.001; // on each of the nine cosines between the sides, so that long boxes meet before they touch
const cosines = new Float64Array(9);
const sizes = new Float64Array(9); // without a sign, and with the slack
const between = new Float64Array(3); // from the one middle to the other, along the sides of the first

/** Two boxes are apart if they are so along a side of one of them or across two sides (0x296040). */
function boxesMeet(a, b, dx, dy, dz) {
  const [p, q, m, n] = [a.axes, b.axes, a.half, b.half];
  for (let i = 0; i < 3; i++) {
    const [x, y, z] = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
    between[i] = dx * x + dy * y + dz * z;
    for (let j = 0; j < 3; j++) {
      cosines[i * 3 + j] = x * q[j * 3] + y * q[j * 3 + 1] + z * q[j * 3 + 2];
      sizes[i * 3 + j] = Math.abs(cosines[i * 3 + j]) + SLACK;
    }
    if (Math.abs(between[i]) > m[i] + n[0] * sizes[i * 3] + n[1] * sizes[i * 3 + 1] + n[2] * sizes[i * 3 + 2]) return false;
  }
  for (let j = 0; j < 3; j++) {
    const way = between[0] * cosines[j] + between[1] * cosines[3 + j] + between[2] * cosines[6 + j];
    if (Math.abs(way) > n[j] + m[0] * sizes[j] + m[1] * sizes[3 + j] + m[2] * sizes[6 + j]) return false;
  }
  for (let i = 0; i < 3; i++) {
    const [i1, i2] = [(i + 1) % 3, (i + 2) % 3];
    for (let j = 0; j < 3; j++) {
      const [j1, j2] = [(j + 1) % 3, (j + 2) % 3];
      const way = between[i2] * cosines[i1 * 3 + j] - between[i1] * cosines[i2 * 3 + j];
      if (Math.abs(way) > m[i1] * sizes[i2 * 3 + j] + m[i2] * sizes[i1 * 3 + j]
        + n[j1] * sizes[i * 3 + j2] + n[j2] * sizes[i * 3 + j1]) return false;
    }
  }
  return true;
}

/**
 * How far the ball is from the point of the box that is nearest to it (0x296600). The matrices of the walls make boxes
 * one part in ten thousand smaller, and that is not made up for: 1 mm at a long wall.
 */
function ballMeetsBox(ball, { half, axes, scale }, dx, dy, dz) {
  let rest = ball.radius * ball.radius;
  for (let i = 0; i < 3; i++) {
    const along = Math.abs(dx * axes[i * 3] + dy * axes[i * 3 + 1] + dz * axes[i * 3 + 2]);
    const off = along - scale[i] * Math.min(scale[i] * along, half[i]);
    rest -= off * off;
  }
  return rest >= 0;
}

/** The balls around the groups that two shapes are in. A shape that has grown out of its own is only felt inside of it (0x295aa0). */
function groupsMeet({ middle: a, group: one }, { middle: b, group: other }) {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2 < (one + other) ** 2;
}

/** Whether two of the solids in `Solids.list` are in each other (0x295e10). */
export function meet(a, b) {
  if (!a.there || !b.there) return false;
  if ((a.sized || b.sized) && !groupsMeet(a, b)) return false;
  const [x, y, z] = [b.at[0] - a.at[0], b.at[1] - a.at[1], b.at[2] - a.at[2]];
  const reach = (a.reach + b.reach) * (a.box && b.box ? 1 + 3 * SLACK : 1);
  if (x * x + y * y + z * z >= reach * reach) return false;
  if (a.box) return b.box ? boxesMeet(a, b, x, y, z) : ballMeetsBox(b, a, x, y, z);
  return !b.box || ballMeetsBox(a, b, x, y, z);
}

/**
 * One node of the other after the other, each of them with all of the own shapes (0x295aa0, from 0x295d38 on). But within
 * a pair of nodes the own shapes come first, and each is tried with all of that node (from 0x295c40 on).
 */
function firstTouch(solids, bits, others, theirBits) {
  for (let from = 0, to = 0; from < others.length; from = to) {
    const { node, mask } = others[from];
    while (to < others.length && others[to].node === node) to += 1;
    if ((mask & theirBits) === 0) continue;
    for (const mine of solids) {
      if ((mine.mask & bits) === 0) continue;
      for (let i = from; i < to; i += 1) if (meet(mine, others[i])) return [mine, others[i]];
    }
  }
  return null;
}

/** Branch by branch, as the original goes through them: in the files of the places they lie level by level. */
const branches = (nodes) => nodes.flatMap((node) => [node, ...branches(node.children)]);

/** The balls and boxes of a hit file with one of the bits of `mask`, where they are now. */
export class Solids {
  #joined = []; // `{ solids, frames }` of others that go along

  constructor(hits, mask) {
    const nodes = hits.roots ? branches(hits.roots) : hits.nodes;
    this.list = nodes.filter((node) => (node.mask & mask) !== 0).flatMap((node) => node.shapes
      .filter(({ skipped }) => !skipped)
      .map(({ box, center, half, radius, id }) => ({
        node, bone: node.bone, mask: node.mask, box, half, radius, id, from: center, at: [...center],
        axes: new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]), scale: [1, 1, 1], reach: box ? Math.hypot(...half) : radius, there: node.bone < 0,
        around: node.center ?? center, middle: [...node.center ?? center], group: node.radius ?? Infinity, sized: false,
      })));
  }

  /** A clip changes the size of a ball, the first with that number (0x2aba30, 0x2abc90). The one of its group stays. */
  resize(id, radius) {
    const ball = this.list.find((solid) => solid.id === id);
    if (ball) Object.assign(ball, { radius, reach: radius, sized: true });
  }

  /** `frames`: as in `castRay`. The shapes only move and turn. */
  place(frames) {
    for (const solid of this.list) {
      if (solid.bone < 0) continue;
      const matrix = frames(solid.bone);
      solid.there = matrix !== null;
      if (!matrix) continue;
      const [[x, y, z], [u, v, w]] = [solid.from, solid.around];
      for (let i = 0; i < 3; i++) {
        solid.at[i] = matrix[i] * x + matrix[4 + i] * y + matrix[8 + i] * z + matrix[12 + i];
        solid.middle[i] = matrix[i] * u + matrix[4 + i] * v + matrix[8 + i] * w + matrix[12 + i];
      }
      if (!solid.box) continue;
      for (let i = 0; i < 9; i += 3) {
        const column = (i / 3) * 4;
        const size = Math.hypot(matrix[column], matrix[column + 1], matrix[column + 2]) || 1;
        for (let k = 0; k < 3; k++) solid.axes[i + k] = matrix[column + k] / size;
        solid.scale[i / 3] = size;
      }
    }
    for (const { solids, frames: theirs } of this.#joined) solids.place(theirs);
  }

  /** Those of a thing in the hands count too, after the own ones (0x2981f0). */
  join(solids, frames) {
    this.#joined.push({ solids, frames });
  }

  part(solids) {
    this.#joined = this.#joined.filter((other) => other.solids !== solids);
  }

  /** All that count. `list` has only the own ones. */
  get all() {
    return this.#joined.length ? [this, ...this.#joined.map(({ solids }) => solids)].flatMap(({ list }) => list) : this.list;
  }

  move(x, z, y = 0) {
    for (const { at, middle } of this.all) for (const place of [at, middle]) {
      place[0] += x;
      place[1] += y;
      place[2] += z;
    }
  }

  /** The own ones and each of those that go along. */
  get #sets() {
    return [this.list, ...this.#joined.map(({ solids }) => solids.list)];
  }

  /**
   * The first of these and of those that are in each other, or null. Only shapes with one of the bits count.
   * All of one set are tried with all of another before the next set has its turn (0x2959b0).
   */
  touch(others, bits = ALL, theirBits = ALL) {
    for (const mine of this.#sets) for (const theirs of others.#sets) {
      const touch = firstTouch(mine, bits, theirs, theirBits);
      if (touch) return touch;
    }
    return null;
  }
}
