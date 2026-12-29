// What the files of a window say: `d/win/NNN` with its clips. Its parts, its text areas, and where a pose puts them.
// The files count x to the left and y up.

import { ROOT_BONE, readUvAnimations } from '../formats/animation.mjs';
import { notesOf } from '../formats/model.mjs';
import { isTranslated } from './translation.mjs';

/** Text areas are the nodes 300, 301 ... (0x34b620) */
export const FIRST_TEXT = 300;
export const TEXT_SIZE = 20;
export const WHITE = [1, 1, 1];

export const OPENING = 1;
export const IDLE = 2;
export const CLOSING = 3;

/** The clips a window has, if they are not just these three. */
const USUAL = [OPENING, IDLE, CLOSING];
const CLIPS = {
  1: [1, 2, 3, 4], 2: [1, 2, 3, 4, 5], 3: [1, 2], 4: [1], 5: [2], 6: [1, 2, 3, 4], 7: [4, 5], 8: [1, 2, 3, 4, 5],
  9: [1, 2, 3, 4], 10: [1, 2, 3, 4], 16: [1, 2, 3, 4, 5, 6, 7], 18: [1, 2, 3, 4, 5, 6, 7], 20: [2],
  21: [2, 4, 5, 6], 22: [2, 4, 5, 6], 23: [2, 4, 5, 6], 31: [2, 4, 5, 6], 32: [2, 4, 5, 6], 33: [2],
  36: [1, 2, 3, 4, 5, 6, 7, 8], 37: [1, 2, 3, 4, 5, 6, 7], 43: [1, 2, 4, 5], 46: [2], 47: [2], 52: [1, 2],
  53: [1, 2, 3, 4, 5, 6], 55: [1, 2],
};
const WITHOUT_CURVES = [5, 20, 33, 46];

/** These lay their lines around the node: line i of n has its top at (i - n / 2) lines, less half a letter (0x34a4e0). */
const TEXT_BLOCKS = [25, 41, 60];
const NARROW = { window: 35, areas: 14, squeeze: 0.7 }; // the names of the tunes, not the page number (0x35ae60)

/** How wide a line of a window can be in Latin letters, in pixels. Japanese ones always fit. The lists 39, 40, 42 and 59 grow up to it. */
const ROOMS = {
  8: 570, 11: 180, 16: 500, 18: 450, 24: 330, 25: 440, 29: 500, 34: 440, 35: 220, 36: 460, 37: 172, 38: 300, 39: 504, 40: 552, 41: 480,
  42: 552, 44: 330, 54: 320, 59: 540, 60: 480,
};

/** How far apart the rows of a text are in Latin letters, by window: these reach below their line, and would touch the next. */
const LATIN_LINES = { 10: 32, 13: 29, 25: 26, 30: 32, 36: 32 };

/** All files of a window: `{ model, clips, ready, missing }`. They start to load with this. */
export function windowFiles(assets, n) {
  const clips = new Map((CLIPS[n] ?? USUAL).map((slot) => [slot, {
    motion: assets.windowClip(n, slot),
    curves: WITHOUT_CURVES.includes(n) ? null : assets.windowCurves(n, slot),
  }]));
  const model = assets.window(n);
  const handles = [model, ...[...clips.values()].flatMap(({ motion, curves }) => (curves ? [motion, curves] : [motion]))];
  return {
    model,
    clips,
    get ready() {
      return handles.every((handle) => handle.ready);
    },
    get missing() {
      return handles.some((handle) => handle.ready && !handle.data);
    },
  };
}

/** A text area without a word. */
export const plainArea = () => ({ x: 0, y: 0, z: 0, squeeze: 1, room: Infinity, block: false, lines: [] });

function readArea(id, notes, n) {
  const number = (name, usual) => (Number.isFinite(parseFloat(notes[name])) ? parseFloat(notes[name]) : usual);
  const size = number('fontsize', TEXT_SIZE);
  const usual = number('linespace', size);
  const line = isTranslated() ? Math.max(usual, LATIN_LINES[n] ?? 0) : usual;
  const block = TEXT_BLOCKS.includes(n);
  return {
    ...plainArea(),
    node: id,
    size,
    line,
    y: ((block ? 1 : -1) * (line - usual)) / 2, // so that the middle of two rows stays where it was
    align: number('fontcenter', 0) ? 'center' : number('fontright', 0) ? 'right' : 'left',
    block,
    squeeze: n === NARROW.window && id < FIRST_TEXT + NARROW.areas ? NARROW.squeeze : 1,
    room: isTranslated() ? ROOMS[n] ?? Infinity : Infinity,
    color: ['r', 'g', 'b'].map((part) => number(`fontcolor_${part}`, 1)),
    alpha: number('fontcolor_a', 1),
  };
}

/** By the kind of letters, for the lines have other places, and by model, for many windows can share one file. */
const layouts = { translated: new WeakMap(), ja: new WeakMap() };
const ourLayouts = () => layouts[isTranslated() ? 'translated' : 'ja'];

/** What a window needs from its model: nodes in the file's order, meshes and text areas. */
export function layoutOf(model, n) {
  const known = ourLayouts().get(model);
  if (known) return known;
  const [{ frames, bones, geometries, atomics }] = model.clumps;
  const shifts = new Map((model.uvAnimations ? readUvAnimations(model.uvAnimations) : []).map((one) => [one.name, one]));
  const withMesh = new Set(atomics.map(({ frame }) => frame));
  const nodes = frames.map(({ bone, parent, matrix }, i) => ({
    id: bone,
    parent,
    matrix,
    bone: bone === null ? -1 : bones.findIndex(({ id }) => id === bone),
    tint: withMesh.has(i) ? i : parent, // text takes the colour of the part it lies on (0x34b6a0)
  }));
  const layout = {
    nodes,
    byId: new Map(nodes.map(({ id }, i) => [id, i])),
    bones: bones.length,
    meshes: atomics.map(({ frame, geometry: number }) => {
      const geometry = geometries[number];
      const [material] = geometry.materials; // there is one in every window
      return {
        node: frame,
        geometry,
        texture: material.texture,
        shift: shifts.get(material.effect?.uvAnimations[0]) ?? null,
        // Adds its light instead of covering what is behind (0x34cd00, 0x2a53b0).
        adds: notesOf(frames[frame].userData).transparent === '2',
      };
    }),
    areas: frames.flatMap(({ bone, userData }, i) => (
      bone >= FIRST_TEXT && bone < ROOT_BONE && !withMesh.has(i) ? [readArea(bone, notesOf(userData), n)] : [])),
  };
  ourLayouts().set(model, layout);
  return layout;
}

/** The layout as long as there is no file. */
export const EMPTY = { nodes: [], byId: new Map(), bones: 0, meshes: [], areas: [] };

/** Places of nodes: so many numbers each, right, up, at and position, as in the files. */
export const MATRIX = 12;

/** One node inside its parent, stretched if there is a `move`. */
function writeLocal(out, { id, bone, matrix }, pose, move) {
  if (bone < 0) {
    out.set(matrix);
  } else if (id === ROOT_BONE) {
    out.set([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]); // its keys hold a scale that the game takes out again (0x2889e0)
  } else {
    const { rotations: r, positions: p, scales } = pose;
    const [x, y, z, w] = [r[bone * 4], r[bone * 4 + 1], r[bone * 4 + 2], r[bone * 4 + 3]];
    const [a, b, c] = scales ? [scales[bone * 3], scales[bone * 3 + 1], scales[bone * 3 + 2]] : WHITE;
    out[0] = (1 - 2 * (y * y + z * z)) * a;
    out[1] = 2 * (x * y + w * z) * a;
    out[2] = 2 * (x * z - w * y) * a;
    out[3] = 2 * (x * y - w * z) * b;
    out[4] = (1 - 2 * (x * x + z * z)) * b;
    out[5] = 2 * (y * z + w * x) * b;
    out[6] = 2 * (x * z + w * y) * c;
    out[7] = 2 * (y * z - w * x) * c;
    out[8] = (1 - 2 * (x * x + y * y)) * c;
    for (let k = 0; k < 3; k += 1) out[9 + k] = p[bone * 3 + k];
  }
  if (!move) return;
  if (move.place) out.set(move.place, 9);
  for (const k of [0, 3, 6]) out[k] *= move.scaleX;
  for (const k of [1, 4, 7]) out[k] *= move.scaleY;
}

/** `inner` inside of `outer`. They lie in lists of such places, from `at` and `from` on. */
function putInside(inner, outer, from, out, at) {
  for (let row = 0; row < MATRIX; row += 3) {
    for (let k = 0; k < 3; k += 1) {
      out[at + row + k] = inner[row] * outer[from + k] + inner[row + 1] * outer[from + 3 + k] + inner[row + 2] * outer[from + 6 + k]
        + (row === 9 ? outer[from + 9 + k] : 0);
    }
  }
}

/** Turns a node on the screen, clockwise, with the parts on it. */
function turnOnScreen(out, at, angle) {
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  for (let row = at; row < at + 9; row += 3) {
    const [x, y] = [out[row], out[row + 1]];
    out[row] = x * cos - y * sin;
    out[row + 1] = x * sin + y * cos;
  }
}

const local = new Float32Array(MATRIX);

/** Where a window stands that hangs on nothing. */
export const NOWHERE = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];

/** `place`, right, up and at of a point `[x, y, z]` inside a node of another window. */
export function placeInside(matrices, node, point) {
  const out = new Float32Array(MATRIX);
  putInside([1, 0, 0, 0, 1, 0, 0, 0, 1, ...point], matrices, node * MATRIX, out, 0);
  return out;
}

/** Puts all nodes in their places. Parents come before their children in the files. `base`: what the window hangs on. */
export function placeNodes({ nodes }, pose, moves, out, base = NOWHERE) {
  nodes.forEach((node, i) => {
    const move = moves.get(node.id);
    writeLocal(local, node, pose, move);
    const at = i * MATRIX;
    if (node.parent < 0) putInside(local, base, 0, out, at);
    else putInside(local, out, node.parent * MATRIX, out, at);
    if (!move) return;
    out[at + 9] -= move.x; // on the screen: some parents are turned, like the panel of the log
    out[at + 10] -= move.y;
    if (move.turn) turnOnScreen(out, at, move.turn);
  });
}

/** Left, top, right and bottom of a mesh in the window's own pixels. */
export function boxOf(positions, matrices, node) {
  const m = matrices.subarray(node * MATRIX, (node + 1) * MATRIX);
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    const x = -(positions[i] * m[0] + positions[i + 1] * m[3] + positions[i + 2] * m[6] + m[9]);
    const y = -(positions[i] * m[1] + positions[i + 1] * m[4] + positions[i + 2] * m[7] + m[10]);
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x);
    box[3] = Math.max(box[3], y);
  }
  return box;
}
