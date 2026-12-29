// The game's own windows, panels and menus: `d/win/NNN`, 001 to 060. Call `update()` 60 times a second, then let the
// page draw. Everything given out is in pixels of the 640x480 picture, x right and y down. A smaller z lies in front.

import { countFrames, createPose, samplePose, sampleUv } from '../formats/animation.mjs';
import { sampleCurve } from '../formats/curves.mjs';
import { ClipPlayer } from '../formats/sequence.mjs';
import { textWidth } from './letters.mjs';
import { isTranslated, t } from './translation.mjs';
import { labelWidth, labelsOf } from './window-labels.mjs';
import {
  CLOSING, EMPTY, FIRST_TEXT, IDLE, MATRIX, NOWHERE, OPENING, TEXT_SIZE, WHITE, boxOf, layoutOf, placeInside, placeNodes, plainArea,
  windowFiles,
} from './window-files.mjs';

const MIDDLE = { x: 320, y: 240 };
const LIT_FRAME = 10; // where the picture animation of a part shows its lit cell (0x298ba0)
const UNTINTED = [1, 1, 1, 1];

/** The line of a list that is picked, and the entry picked in the log (`cmnparam.hpd`, 0x2cd340). */
export const CHOSEN = [0.73, 0.93, 0.32];

/**
 * Lists that grow with their text. From the middle to all sides, or up and to the right (0x34e480, 0x34ecc0).
 * `columns` is what fits before a list grows, `first` the first of its nine pieces.
 */
const LISTS = {
  39: { fromMiddle: false, columns: 5, first: 100 },
  40: { fromMiddle: true, columns: 5, first: 100 },
  42: { fromMiddle: true, columns: 5, first: 100 },
  59: { fromMiddle: true, columns: 18, first: 201 },
};

const LABEL_RIM = 8; // how far a word can be clicked beside its letters

const TALK = 8;
const PORTRAIT = { face: 100, frame: 101, step: 10 };

const limit = (n) => Math.min(Math.max(n, 0), 1);

/** How long the original takes a line of a list to be, in whole letters of full width. Latin ones need all their room. */
function countColumns(text) {
  const columns = textWidth(t(text), 2) / 2;
  return isTranslated() ? Math.ceil(columns) : Math.floor(columns);
}

const sameLine = (a, b) => a.text === b.text && a.color === b.color;

/**
 * One window. It is made closed: `open()` it, `update()` it 60 times a second, `close()` it, and drop it once it is `gone`.
 *
 * Files are loaded from the moment it is made, so make it early if it has to open in time.
 *
 * Free to change at any time:
 * - `x`, `y`, `z`, or `shift`, which is in pixels
 * - `hidden`: not drawn, but goes on. `hiddenNodes`: the same for single parts, with all that hangs on them.
 *   `blankNodes`: only their own picture isn't drawn
 * - `lit`: the parts under the cursor or switched on, by node id
 * - `pictures`: `{ image, node, x, y, width, height, z, alpha, shade, fades }`. `image` is a handle of the page's pictures,
 *   or null for a plain black plate.
 *   `x` and `y` are its middle, counted from the `node`, or from the corner of the screen without one. The size is the
 *   picture's own if left out. `z` counts from the node or window, -5 if left out. `shade` 0.5 is half as bright.
 *   A picture shows at full strength from the first frame of the opening to the last before the closing, as in the
 *   original, unless it `fades` with its node
 * - `areas`: the text areas by node id, `{ node, x, y, z, size, line, align, block, squeeze, room, color, alpha, lines }`.
 *   `x`, `y` and `z` move it away from its node. A line wider than `room` is pressed together. `setText` fills them. `letterAlphas`, if there, says how solid the
 *   letters are, one after the other
 * - `labels`: the plain words of its menus, see window-labels.mjs. They are lit with their node, or by a `lit` of their own
 * - `instant`: opening, closing and turning pages take no time, and endless clips stand still at their beginning
 */
export class Window {
  #files;
  #layout = EMPTY;
  #player;
  #state = 'new'; // then 'open', 'closing' and 'gone'
  #asked = []; // clips asked for before the files were there
  #afterwards = null; // the endless clip that comes when all others are over
  #slot = null; // what is posed now
  #frame = 0;
  #idle = IDLE;
  #pose = null;
  #matrices = new Float32Array(0);
  #resting = null; // the matrices of the idle clip, once somebody asks for them
  #posed = false;
  #colors = new Float32Array(0);
  #moves = new Map();
  #changes = new Map();
  #hold = null; // `{ window, node, point }`: what it hangs on
  #stretch = null;
  #scale = 1;
  #portrait;
  #words; // labels that take the place of its own, or null

  hidden = false;
  /** Stands still, clips and all. */
  rests = false;
  hiddenNodes = new Set();
  blankNodes = new Set();
  lit = new Set();
  pictures = [];
  areas = new Map();
  labels = [];
  /**
   * The parts to draw: `{ node, geometry, texture, adds, matrix, color, isWord }`. `matrix` and `color` change with the clip.
   * Of those with `isWord` the picture is nothing but the word of a label, which takes its place.
   */
  meshes = [];

  /**
   * Without a number it is a bare layer for text and pictures of your own (`addArea`, `pictures`). `scale` makes all of
   * the window smaller or bigger, letters and all, from the upper left corner of the picture on. `words` are labels that
   * it gets instead of its own.
   */
  constructor(n = null, assets = null, { x = MIDDLE.x, y = MIDDLE.y, z = 0, instant = false, scale = 1, words = null } = {}) {
    Object.assign(this, { n, x, y, z, instant });
    this.#scale = scale;
    this.#words = words;
    this.#files = n === null ? null : windowFiles(assets, n);
    this.#player = new ClipPlayer({
      length: (slot) => {
        const motion = this.#files?.clips.get(slot)?.motion.data;
        return motion?.[0]?.tracks.length === this.#layout.bones ? countFrames(motion) : 0;
      },
      begin: (slot) => { this.#slot = slot; },
      show: (frame) => { this.#frame = frame; },
    });
    if (n === TALK) this.portrait = 0;
    this.#setUp();
  }

  /** The files are there, or are known to be missing. Nothing moves before that. */
  get ready() {
    return !this.#files || this.#files.ready;
  }

  /** True if one of its files is not on the disc or damaged. Without its model it draws nothing, but opens and closes. */
  get missing() {
    return this.#files !== null && this.#files.missing;
  }

  #setUp() {
    if (!this.#files?.ready || !this.#files.model.data || this.#layout !== EMPTY) return;
    this.#layout = layoutOf(this.#files.model.data, this.n);
    const { nodes, bones, meshes, areas } = this.#layout;
    this.#pose = createPose(bones, true);
    this.#matrices = new Float32Array(nodes.length * MATRIX);
    this.#colors = new Float32Array(nodes.length * 4).fill(1);
    const labels = labelsOf(this.n);
    this.labels = [...(this.#words ?? labels), ...this.labels];
    this.meshes = meshes.map((mesh) => ({
      ...mesh,
      isWord: labels.some(({ node, onPlate }) => !onPlate && node === nodes[mesh.node].id),
      matrix: this.#matrices.subarray(mesh.node * MATRIX, (mesh.node + 1) * MATRIX),
      color: this.#colors.subarray(mesh.node * 4, (mesh.node + 1) * 4), // takes the place of the material's (0x2992e0)
    }));
    // Areas that were given text before the file came keep it.
    for (const area of areas) this.areas.set(area.node, { ...this.#scaled(area), ...this.areas.get(area.node) });
    if (this.n in LISTS) this.#setLinePitch();
    if (this.#stretch) this.stretch = this.#stretch;
    for (const args of this.#asked.splice(0)) this.play(...args);
  }

  // Opening and closing

  /** Plays the opening, then the idle clip for ever. A window of the title or a page has other clips for them. */
  open({ enter = OPENING, idle = IDLE } = {}) {
    this.#state = 'open';
    this.#idle = idle;
    this.#resting = null;
    this.#posed = false;
    this.#colors.fill(1);
    this.play(enter, { replace: true });
    return this.play(idle, { loop: true });
  }

  /** From now on it counts as closed, although it takes a moment to go. */
  close({ leave = CLOSING } = {}) {
    if (!this.isOpen) return this;
    this.#state = 'closing';
    this.play(leave, { replace: true });
    if (this.instant || !this.#posed || !this.#player.current) this.#state = 'gone';
    return this;
  }

  /**
   * Plays a clip once those before it are over. An endless one (`loop`) gives way to any other at once, and there is only
   * ever one of them, the last that was asked for. `replace` breaks off everything.
   */
  play(slot, { loop = false, replace = false } = {}) {
    this.#setUp();
    if (!this.ready) {
      if (replace) this.#asked = [];
      this.#asked.push([slot, { loop, replace }]);
      return this;
    }
    const { current } = this.#player;
    const endless = current?.loops === -1;
    if (endless && loop && !replace && current.slot === slot) return this; // 0x34bbd0
    if (replace || endless) this.#player.clear();
    this.#afterwards = loop ? slot : null;
    if (!loop) this.#player.add({ slot });
    return this;
  }

  /** Its opening, the turning of its page or its closing is over at once, if the files are there. */
  finish() {
    if (!this.busy && this.isOpen) return;
    const { instant } = this;
    this.instant = true;
    this.update();
    this.instant = instant;
  }

  /** From `open` to `close`. The story goes on as soon as this is false (0x2baf00). */
  get isOpen() {
    return this.#state === 'open';
  }

  /** The window is in its place and takes input: its opening, or the turning of a page, is over. */
  get settled() {
    return this.isOpen && !this.busy;
  }

  /** A clip with an end is playing, or the files are on their way. */
  get busy() {
    if (!this.ready) return true;
    if (!this.#files?.model.data) return false;
    const { current } = this.#player;
    return this.#asked.length > 0 || this.#afterwards !== null || (current !== null && current.loops !== -1);
  }

  get gone() {
    return this.#state === 'gone';
  }

  /** The clip that plays, and the frame it is at. */
  get clip() {
    return { slot: this.#player.current?.slot ?? null, frame: this.#frame };
  }

  update() {
    if (this.gone || this.rests) return;
    this.#setUp();
    if (this.#layout !== EMPTY && this.#state !== 'new') this.#step();
  }

  #step() {
    const player = this.#player;
    player.update(this.instant && player.current?.loops === -1 ? 0 : 1);
    while (this.instant && player.current && player.current.loops !== -1) {
      player.update(Math.max(1, player.current.end - player.time));
    }
    if (!player.current && this.#afterwards !== null) {
      player.add({ slot: this.#afterwards, loops: -1 });
      this.#afterwards = null;
      player.update();
    }
    if (this.#state === 'closing' && !player.current) {
      this.#state = 'gone';
      return;
    }
    if (this.#slot === null) return;
    const { motion, curves } = this.#files.clips.get(this.#slot);
    samplePose(motion.data[0], this.#frame / 60, this.#pose);
    this.#place(this.#pose, this.#matrices, this.#base());
    if (curves?.data) this.#color(curves.data);
    this.#posed = true;
  }

  /**
   * Hangs this window on a node of another one, whose place it then takes. `point` is [x, y, z] in that node, as the files
   * count. Update the other one first.
   */
  hangOn(window, node, point) {
    this.#hold = { window, node, point };
    return this;
  }

  #place(pose, out, base) {
    placeNodes(this.#layout, pose, this.#moves, out, base);
    if (this.#scale === 1) return;
    for (let i = 0; i < out.length; i += 1) if (i % 3 < 2) out[i] *= this.#scale; // right and down, but not the depth
  }

  #scaled(area) {
    const scale = this.#scale;
    return { ...area, x: area.x * scale, y: area.y * scale, size: area.size * scale, line: area.line * scale, room: area.room * scale };
  }

  #base() {
    if (!this.#hold) return NOWHERE;
    const { window, node, point } = this.#hold;
    [this.x, this.y, this.z] = [window.x, window.y, window.z];
    const i = window.#at(node);
    return i === undefined ? NOWHERE : placeInside(window.#matrices, i, point);
  }

  #color({ tracks, duration }) {
    for (const track of tracks) {
      const node = this.#layout.byId.get(track.target);
      if (node === undefined) continue;
      const out = track.channel === 'alpha' ? this.#colors.subarray(node * 4 + 3, node * 4 + 4)
        : this.#colors.subarray(node * 4, node * 4 + 3);
      sampleCurve(track, this.#frame, duration, out);
      for (let i = 0; i < out.length; i += 1) out[i] = limit(out[i]); // some curves leave 0 to 1
    }
  }

  // Places

  /** How far the window is from its normal place, in pixels: to the right and down. */
  get shift() {
    return { x: MIDDLE.x - this.x, y: MIDDLE.y - this.y };
  }

  set shift({ x, y }) {
    this.x = MIDDLE.x - x;
    this.y = MIDDLE.y - y;
  }

  #at(id) {
    return this.#posed ? this.#layout.byId.get(id) : undefined;
  }

  /** Where a node is now, with the colour its clip gives it. Null if there is none or nothing is shown yet. */
  node(id) {
    const i = this.#at(id);
    if (i === undefined) return null;
    const m = this.#matrices.subarray(i * MATRIX, (i + 1) * MATRIX);
    const [r, g, b, alpha] = this.#colors.subarray(i * 4, i * 4 + 4);
    return {
      x: MIDDLE.x - this.x - m[9],
      y: MIDDLE.y - this.y - m[10],
      z: this.z + m[11],
      scaleX: Math.hypot(m[0], m[3], m[6]),
      scaleY: Math.hypot(m[1], m[4], m[7]),
      color: [r, g, b],
      alpha,
    };
  }

  #box(id, matrices) {
    const i = this.#layout.byId.get(id);
    const mesh = this.#layout.meshes.find(({ node }) => node === i);
    if (!mesh) return null;
    const { x, y } = this.shift;
    const [left, top, right, bottom] = boxOf(mesh.geometry.positions, matrices, i);
    const [from, to] = this.#wordEnds(id, -matrices[i * MATRIX + 9], [left, right]);
    return [from + x, top + y, to + x, bottom + y];
  }

  /** The left and right end of a part. A word that leaves the place of its picture takes them along. */
  #wordEnds(id, middle, [left, right]) {
    const label = this.labels.find(({ node, onPlate }) => node === id && !onPlate);
    if (!label) return [left, right];
    const width = labelWidth(label);
    const start = middle + label.x - (label.align === 'left' ? 0 : width / 2);
    return start >= left && start + width <= right ? [left, right] : [start - LABEL_RIM, start + width + LABEL_RIM];
  }

  /** The place for a button on one of the `labels` that a node has besides its own: as high as that, and as wide as its word. */
  labelBox(label) {
    const own = this.restBox(label.node);
    if (!own) return null;
    const middle = this.shift.x - this.#rest()[this.#layout.byId.get(label.node) * MATRIX + 9] + label.x;
    const down = label.y - this.labels.find(({ node }) => node === label.node).y;
    const width = labelWidth(label);
    const left = middle - (label.align === 'left' ? 0 : width / 2);
    return [left - LABEL_RIM, own[1] + down, left + width + LABEL_RIM, own[3] + down];
  }

  /** The box `[left, top, right, bottom]` around a part, now. */
  box(id) {
    return this.#posed ? this.#box(id, this.#matrices) : null;
  }

  /** The same once the window has opened: the place for a button. Null while the files are on their way. */
  restBox(id) {
    const rest = this.#rest();
    return rest && this.#box(id, rest);
  }

  #rest() {
    const motion = this.#files?.clips.get(this.#idle)?.motion.data;
    if (this.#layout === EMPTY || !motion) return null;
    if (!this.#resting) {
      this.#resting = new Float32Array(this.#matrices.length);
      const pose = samplePose(motion[0], 0, createPose(this.#layout.bones, true));
      this.#place(pose, this.#resting);
    }
    return this.#resting;
  }

  /**
   * Moves a part by pixels from where its clip has it, and stretches it from its node on. `turn` turns it on the screen,
   * clockwise in radians. `place` is [x, y, z] in what it hangs on, as the files count, instead of the place in its clip.
   * Null puts it back.
   */
  moveNode(id, move) {
    if (move) this.#moves.set(id, { x: 0, y: 0, scaleX: 1, scaleY: 1, ...move });
    else this.#moves.delete(id);
    this.#resting = null;
  }

  // What the page draws

  /**
   * What the program itself changes about a part, whatever its clip does. Null puts it back.
   * - `time`: the frame of its picture animation
   * - `cell`: moves its picture to the right, in parts of the texture
   * - `cut`: [from, to], how much of it shows, 0 to 1 from its left edge on the screen. The picture is cut, not squeezed
   * - `color`: [red, green, blue, alpha], times what the clip gives
   */
  change(id, change) {
    if (change) this.#changes.set(id, change);
    else this.#changes.delete(id);
  }

  /** The change of one of the `meshes`, or undefined. */
  changeOf({ node }) {
    return this.#changes.get(this.#layout.nodes[node].id);
  }

  /** Something of it can be seen. */
  get visible() {
    return !this.hidden && (this.#posed || !this.#files) && (this.isOpen || this.#state === 'closing');
  }

  /** Whether the picture of one of the `meshes` is drawn. */
  draws(mesh) {
    return !mesh.isWord && mesh.color[3] > 0 && !this.blankNodes.has(this.#layout.nodes[mesh.node].id) && this.shows(mesh);
  }

  /** Whether a part of `meshes` is there: neither it nor what it hangs on is hidden. */
  shows({ node }) {
    for (let i = node; i >= 0; i = this.#layout.nodes[i].parent) {
      if (this.hiddenNodes.has(this.#layout.nodes[i].id)) return false;
    }
    return true;
  }

  /** Where something on a node is: `{ x, y, z, tint }` with the colour of the part, or null if it isn't shown. */
  #anchor(id) {
    const { x, y } = this.shift;
    if (id === null || id === undefined) return { x: 0, y: 0, z: this.z, tint: UNTINTED };
    const i = this.#at(id);
    if (i === undefined || !this.shows({ node: i })) return null;
    const m = i * MATRIX;
    const tint = this.#layout.nodes[i].tint * 4;
    return {
      x: x - this.#matrices[m + 9],
      y: y - this.#matrices[m + 10],
      z: this.z + this.#matrices[m + 11],
      tint: this.#colors.subarray(tint, tint + 4),
    };
  }

  /**
   * Where a text area is now: `{ x, y, z, tint, alpha }`, or null. `tint` goes over its colours.
   * Text keeps its size, whatever its node does (0x34bd80).
   */
  textPlace(id) {
    const area = this.areas.get(id);
    const at = area?.size ? this.#anchor(area.node) : null; // without a size its file isn't there
    return at && { x: at.x + area.x, y: at.y + area.y, z: at.z + area.z, tint: at.tint, alpha: area.alpha * at.tint[3] };
  }

  /**
   * Where one of the `labels` is now: `{ x, y, z, scaleX, scaleY, tint, alpha, isLit }`, or null. `x` and `y` are its
   * middle or its left end, and it grows and fades with its node.
   */
  labelPlace({ node: id, x, y, rest, lit = this.lit.has(id) }) {
    const node = this.node(id);
    if (!node || !this.shows({ node: this.#at(id) })) return null;
    const [scaleX, scaleY] = [node.scaleX / rest, node.scaleY / rest];
    return {
      x: node.x + x * scaleX, y: node.y + y * scaleY, z: node.z, scaleX, scaleY, tint: node.color, alpha: node.alpha, isLit: lit,
    };
  }

  /** The same for one of the `pictures`: `{ left, top, width, height, z, alpha }`, or null. */
  picturePlace({ image, node, x = 0, y = 0, width = image.width, height = image.height, z = -5, alpha = 1, fades = false }) {
    const isThere = !image || (image.ready && !image.missing);
    const at = isThere && (fades || this.isOpen) ? this.#anchor(node) : null;
    return at && {
      left: at.x + x - width / 2,
      top: at.y + y - height / 2,
      width,
      height,
      z: at.z + z,
      alpha: fades ? alpha * at.tint[3] : alpha,
    };
  }

  // Lit parts and the face in the talk window

  /** The texture matrix of a mesh, `[a, b, c, d, e, f]` as `sampleUv` gives it, or null if it is not moved. */
  textureShift(mesh) {
    if (!mesh.shift) return null;
    const { id } = this.#layout.nodes[mesh.node];
    const frame = this.#changes.get(id)?.time ?? (this.n === TALK && id === PORTRAIT.face ? (this.#portrait - 1) * PORTRAIT.step
      : this.lit.has(id) ? LIT_FRAME : 0);
    if (frame <= 0) return null;
    mesh.shifts ??= new Map();
    if (!mesh.shifts.has(frame)) mesh.shifts.set(frame, sampleUv(mesh.shift, frame));
    return mesh.shifts.get(frame);
  }

  /** Who is on the picture of window 008: 1 Misato, 2 Gendo, 3 Rei, 4 Asuka, 5 Kaji, 0 nobody. */
  get portrait() {
    return this.#portrait;
  }

  set portrait(number) {
    this.#portrait = number;
    for (const id of [PORTRAIT.face, PORTRAIT.frame]) {
      if (number > 0) this.hiddenNodes.delete(id);
      else this.hiddenNodes.add(id);
    }
  }

  // Lists

  /**
   * Makes a list (039, 040, 042, 059) big enough for `{ columns, rows }`: letters of the longest line, and lines. It gets no
   * wider than the `room` of its text, for a longer line is pressed together to fit into that.
   */
  get stretch() {
    return this.#stretch;
  }

  set stretch(size) {
    this.#stretch = size;
    if (this.#layout === EMPTY || !(this.n in LISTS)) return;
    const { fromMiddle, columns, first } = LISTS[this.n];
    for (let i = 0; i < 9; i += 1) this.moveNode(first + i, null);
    const { size: letter, line, room } = this.areas.get(FIRST_TEXT);
    const wider = letter * Math.max(0, Math.min(size.columns, room / letter) - columns);
    const higher = line * Math.max(0, size.rows - 1);
    const at = (i, k) => -this.#rest()[this.#layout.byId.get(first + i) * MATRIX + 9 + k];
    const [scaleX, scaleY] = [1 + wider / (at(2, 0) - at(1, 0)), 1 + higher / (at(6, 1) - at(3, 1))];
    // How far the first and the last pieces move. The middle ones start where the first ones do and fill the gap.
    const inFile = (places) => places.map((place) => place / this.#scale);
    const across = inFile(fromMiddle ? [-wider / 2, wider / 2] : [0, wider]);
    const down = inFile(fromMiddle ? [-higher / 2, higher / 2] : [-higher, 0]);
    for (let i = 0; i < 9; i += 1) {
      const [column, row] = [i % 3, Math.floor(i / 3)];
      this.moveNode(first + i, {
        x: across[column === 2 ? 1 : 0],
        y: down[row === 2 ? 1 : 0],
        scaleX: column === 1 ? scaleX : 1,
        scaleY: row === 1 ? scaleY : 1,
      });
    }
  }

  /** Puts lines into a list, strings or `{ text, color }`, makes it fit them, and colours the chosen one. */
  setList(lines, chosen = -1) {
    const rows = lines.map((line) => (typeof line === 'string' ? { text: line } : line));
    this.setText(FIRST_TEXT, rows.map((row, i) => (i === chosen ? { ...row, color: CHOSEN } : row)));
    const size = { columns: Math.max(...rows.map(({ text }) => countColumns(text))), rows: rows.length };
    if (size.columns !== this.#stretch?.columns || size.rows !== this.#stretch?.rows) this.stretch = size;
  }

  /** The place of a line's button in an open list, from edge to edge. Null while the files are on their way. */
  rowBox(row) {
    if (!this.#rest()) return null;
    const { node, size, line } = this.areas.get(FIRST_TEXT);
    const top = this.shift.y - this.#rest()[this.#layout.byId.get(node) * MATRIX + 10] + row * line - (line - size) / 2;
    return [this.restBox(100)[0], top, this.restBox(102)[2], top + line];
  }

  /** The lines of a list are as far apart as its first two text nodes (0x34ecc0). */
  #setLinePitch() {
    const y = (id) => this.#rest()[this.#layout.byId.get(id) * MATRIX + 10];
    if (this.#rest()) this.areas.get(FIRST_TEXT).line = y(FIRST_TEXT) - y(FIRST_TEXT + 1);
  }

  // Text

  /**
   * Fills a text area. `text` is a string, with a new line at each \n, or a list of lines: strings or
   * `{ text, color }`. `color` is for the whole area. Null empties it. The game's own words are shown in the language of
   * the page.
   */
  setText(id, text, { color } = {}) {
    if (!this.areas.has(id)) this.areas.set(id, { lines: [] }); // the file is still on its way
    const area = this.areas.get(id);
    const lines = (Array.isArray(text) ? text : text ? t(text).split('\n') : [])
      .map((line) => (typeof line === 'string' ? { text: t(line), color: null } : { color: null, ...line, text: t(line.text) }));
    // The page lays a text out again when the list is another one.
    if (lines.length !== area.lines.length || !lines.every((line, i) => sameLine(line, area.lines[i]))) area.lines = lines;
    if (color) area.color = color;
  }

  /** One more text area than the file has. It hangs on a `node`, or its place counts from the corner of the screen. */
  addArea(id, { node = null, size = TEXT_SIZE, line = size, align = 'left', color = WHITE, alpha = 1, ...rest } = {}) {
    const lines = this.areas.get(id)?.lines ?? [];
    this.areas.set(id, { ...plainArea(), node, size, line, align, color, alpha, ...rest, lines });
  }
}

/** The windows on the screen. Update them all with this. Those that are gone drop out. */
export class WindowSet extends Set {
  update() {
    for (const window of this) {
      window.update();
      if (window.gone) this.delete(window);
    }
  }
}
