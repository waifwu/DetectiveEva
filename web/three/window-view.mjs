// Draws the windows of `engine/windows.mjs` on a see-through canvas over the game. They are flat, so this is
// plain WebGL 2 and needs no three.js: everything is a triangle with a picture, sorted by depth, and one
// draw call for each run of the same picture. The original blends stored colour values, and so does this.

import { threeDigits } from '../../engine/digits.mjs';
import { pictureAddress } from '../../engine/translation.mjs';
import { PAINTED_WORDS } from '../../engine/window-labels.mjs';
import { el } from '../dom.mjs';
import { paintLabel } from '../windows/label-art.mjs';
import { GlyphAtlas, layOut } from '../windows/text.mjs';
import { SOFT } from './soft.mjs';

const SCREEN = { width: 640, height: 480 };
const HIGHEST_RATIO = 2; // more real pixels than this for each CSS pixel can't be seen
const TEXTURES = 16; // win/tex/001.png to 016.png
const PICTURES_KEPT = 24;
const LABELS_KEPT = 96; // two screens full of them, plain and lit
const ATLAS = { first: 1024, last: 4096 };

const WHITE = [1, 1, 1, 1];

const PLAIN = 0;
const TEXTURED = 1;
const LETTER = 2;
const LABEL = 3; // its colours are times its alpha already

const VERTEX = `#version 300 es
  layout(location = 0) in vec2 place;
  layout(location = 1) in vec2 uv;
  layout(location = 2) in vec4 tint;
  layout(location = 3) in vec2 mode;
  out vec2 vUv;
  out vec4 vTint;
  flat out vec2 vMode;
  void main() {
    vUv = uv;
    vTint = tint;
    vMode = mode;
    gl_Position = vec4(place, 0.0, 1.0);
  }`;

const FRAGMENT = `#version 300 es
  precision highp float;
  uniform sampler2D picture;
  in vec2 vUv;
  in vec4 vTint;
  flat in vec2 vMode;
  out vec4 color;
  void main() {
    vec4 texel = texture(picture, vUv);
    if (vMode.x == ${PLAIN}.0) texel = vec4(1.0);
    if (vMode.x == ${LETTER}.0) texel = vec4(1.0, 1.0, 1.0, texel.r);
    if (vMode.x == ${LABEL}.0) {
      color = vec4(texel.rgb * vTint.rgb, texel.a) * vTint.a;
      return;
    }
    texel *= vTint;
    // Without alpha of its own, the light is only added to what lies behind.
    color = vec4(texel.rgb * texel.a, vMode.y > 0.0 ? 0.0 : texel.a);
  }`;

const WHOLE = `#version 300 es
  out vec2 vUv;
  void main() {
    vUv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0;
    gl_Position = vec4(vUv * 2.0 - 1.0, 0.0, 1.0);
  }`;

/** The filter "focus" of the original (0x284450) over the lower windows: mixes in four copies, each moved to another corner. */
const SOFTEN = `#version 300 es
  precision highp float;
  uniform sampler2D picture;
  uniform float strength;
  in vec2 vUv;
  out vec4 color;
  void main() {
    vec2 a = vec2(${SOFT.x / 640}, ${SOFT.y / 448});
    vec2 b = vec2(a.x, -a.y);
    vec4 copies = texture(picture, vUv + a) + texture(picture, vUv - a) + texture(picture, vUv + b) + texture(picture, vUv - b);
    color = mix(texture(picture, vUv), copies / 4.0, strength);
  }`;

const WORDS = 6; // place 2, uv 2, tint and mode in bytes
const BYTES = WORDS * 4;

/** The triangles of one picture, and the runs of them that use the same texture. */
class Batch {
  #floats = new Float32Array(0);
  #bytes = new Uint8Array(0);
  words = new Uint32Array(0);
  length = 0;
  runs = [];
  /** What comes before the vertex `end` goes out of focus, as strongly as `level`. */
  soft = { level: 0, end: 0 };

  clear() {
    this.length = 0;
    this.runs = [];
    this.soft = { level: 0, end: 0 };
  }

  /** All until now is behind the pause. */
  blur(level) {
    this.soft = { level, end: this.length };
    this.runs.push({ texture: null, first: this.length }); // no run lies on both sides
  }

  /** `texture` null: goes with any. */
  begin(texture) {
    const last = this.runs.at(-1);
    if (last && (!texture || !last.texture || last.texture === texture)) last.texture ??= texture;
    else this.runs.push({ texture, first: this.length });
  }

  vertex(x, y, u, v, red, green, blue, alpha, kind, adds) {
    if ((this.length + 1) * WORDS > this.words.length) this.#grow();
    const at = this.length * WORDS;
    this.#floats[at] = x;
    this.#floats[at + 1] = y;
    this.#floats[at + 2] = u;
    this.#floats[at + 3] = v;
    const byte = (at + 4) * 4;
    this.#bytes[byte] = Math.round(red * 255);
    this.#bytes[byte + 1] = Math.round(green * 255);
    this.#bytes[byte + 2] = Math.round(blue * 255);
    this.#bytes[byte + 3] = Math.round(alpha * 255);
    this.words[at + 5] = kind | (adds ? 256 : 0);
    this.length += 1;
  }

  rectangle(left, top, right, bottom, [u0, v0, u1, v1], red, green, blue, alpha, kind) {
    for (const [x, y, u, v] of [
      [left, top, u0, v0], [right, top, u1, v0], [left, bottom, u0, v1],
      [left, bottom, u0, v1], [right, top, u1, v0], [right, bottom, u1, v1],
    ]) this.vertex(x, y, u, v, red, green, blue, alpha, kind, false);
  }

  #grow() {
    const { words } = this;
    this.words = new Uint32Array(Math.max(words.length * 2, 1024 * WORDS));
    this.words.set(words);
    this.#floats = new Float32Array(this.words.buffer);
    this.#bytes = new Uint8Array(this.words.buffer);
  }

  equals(other) {
    if (this.length !== other.length || this.runs.length !== other.runs.length) return false;
    if (this.soft.level !== other.soft.level || this.soft.end !== other.soft.end) return false;
    if (this.runs.some((run, i) => run.texture !== other.runs[i].texture || run.first !== other.runs[i].first)) return false;
    for (let i = this.length * WORDS - 1; i >= 0; i -= 1) if (this.words[i] !== other.words[i]) return false;
    return true;
  }
}

/** The left and right edge of a flat part of four corners: `{ x, u }` each, in its own directions. */
function edgesOf({ positions, uvs: [uv] }) {
  let [low, high] = [0, 0];
  for (let i = 0; i * 3 < positions.length; i += 1) {
    if (positions[i * 3] < positions[low * 3]) low = i;
    if (positions[i * 3] > positions[high * 3]) high = i;
  }
  return [low, high].map((i) => ({ x: positions[i * 3], u: uv[i * 2] }));
}

/** Gives `(x) => [x, u]`, which cuts a bar down to the piece `[from, to]`, counted from its left edge on the screen (0x3442a0). */
function cutter(geometry, [from, to], [axis]) {
  const [low, high] = edgesOf(geometry);
  const [first, last] = axis > 0 ? [1 - to, 1 - from] : [from, to]; // the files count to the left
  return (x) => {
    const way = Math.min(Math.max((x - low.x) / (high.x - low.x), first), last);
    return [low.x + (high.x - low.x) * way, low.u + (high.u - low.u) * way];
  };
}

/** Colours along one side of a place in a picture, by row: the mean of the dots around, or their grain would become stripes. */
function sideOf({ data, width, height }, from, to) {
  return Array.from({ length: height }, (_, y) => {
    const sum = [0, 0, 0];
    let count = 0;
    for (let row = Math.max(0, y - 1); row <= Math.min(height - 1, y + 1); row += 1) {
      for (let x = from; x < to; x += 1, count += 1) for (let k = 0; k < 3; k += 1) sum[k] += data[(row * width + x) * 4 + k];
    }
    return sum.map((one) => one / count);
  });
}

const SIDE = 4; // dots

/** What a plate looks like without its word: from the colours at the left of `dots` over to those at the right. */
function fillFromSides(dots) {
  const { data, width, height } = dots;
  const [left, right] = [sideOf(dots, 0, SIDE), sideOf(dots, width - SIDE, width)];
  for (let i = 0; i < width * height; i += 1) {
    const [x, y] = [i % width, Math.floor(i / width)];
    for (let k = 0; k < 3; k += 1) data[i * 4 + k] = left[y][k] + ((right[y][k] - left[y][k]) * x) / (width - 1);
  }
  return data;
}

const across = (x) => x / (SCREEN.width / 2) - 1;
const down = (y) => 1 - y / (SCREEN.height / 2);

function createProgram(gl, vertex, fragment) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(`the windows can't be drawn: ${gl.getProgramInfoLog(program)}`);
  }
  return program;
}

/**
 * The canvas has to have the shape and place of the 640x480 picture; its real pixels follow its size on the page.
 *
 * `draw(windows)` once per frame. If nothing has changed since the last one, the graphics card isn't touched.
 */
export class WindowView {
  #canvas;
  #gl;
  #box = null; // the size on the page
  #textures = new Map(); // by name, `{ image, texture }`
  #pictures = new Map(); // by image, the last used ones at the end
  #labels = new Map(); // painted labels by what they say and how, the last used ones at the end
  #atlas = null;
  #letters = null; // the texture of the atlas
  #texts = new WeakMap(); // by text area, its letters in real pixels
  #batch = new Batch();
  #drawn = new Batch();
  #programs = null;
  #below = null; // `{ frame, texture, width, height }`: what goes out of focus is drawn in here first

  /** The browser took the graphics card away. It comes back by itself. */
  lost = false;

  /** Throws if the browser has no WebGL 2. */
  constructor(canvas) {
    this.#canvas = canvas;
    this.#gl = canvas.getContext('webgl2', { antialias: false, depth: false });
    if (!this.#gl) throw new Error('no WebGL 2');
    this.#setUp();
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.lost = true;
    });
    canvas.addEventListener('webglcontextrestored', () => this.#restore());
    const observer = new ResizeObserver(([entry]) => { this.#box = entry; });
    try {
      observer.observe(canvas, { box: 'device-pixel-content-box' });
    } catch {
      observer.observe(canvas); // Safari
    }
    const names = Array.from({ length: TEXTURES }, (_, i) => threeDigits(i + 1));
    /** Settles when the pictures of all windows are there. Gives the names of those that are missing: their parts aren't drawn. */
    this.ready = Promise.all(names.map((name) => this.#load(name))).then((loaded) => names.filter((_, i) => !loaded[i]));
  }

  #setUp() {
    const gl = this.#gl;
    this.#programs = { windows: createProgram(gl, VERTEX, FRAGMENT), soften: createProgram(gl, WHOLE, SOFTEN) };
    this.#below = null;
    gl.useProgram(this.#programs.windows);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    for (const [i, size, type, normal, at] of [
      [0, 2, gl.FLOAT, false, 0], [1, 2, gl.FLOAT, false, 8],
      [2, 4, gl.UNSIGNED_BYTE, true, 16], [3, 2, gl.UNSIGNED_BYTE, false, 20],
    ]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, type, normal, BYTES, at);
    }
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    this.#renewAtlas(ATLAS.first);
  }

  #restore() {
    this.lost = false;
    this.#drawn.clear();
    this.#pictures.clear();
    this.#labels.clear();
    this.#letters = null; // gone with all the others
    this.#setUp();
    for (const [name, entry] of this.#textures) entry.texture = this.#createSheet(name, entry.image);
  }

  /** Gives false if it isn't there. */
  async #load(name) {
    const address = pictureAddress(`win/${name}`);
    const image = new Image();
    image.src = address;
    try {
      await image.decode();
    } catch {
      return false;
    }
    if (address !== pictureAddress(`win/${name}`)) return this.#load(name); // the language has changed meanwhile
    this.#gl.deleteTexture(this.#textures.get(name)?.texture ?? null);
    this.#textures.set(name, { image, address, texture: this.#createSheet(name, image) });
    return true;
  }

  /** Paints all words anew. The pictures with words in them come in the other language, and until then the old ones stay. */
  changeLanguage() {
    this.#forgetLabels(0);
    if (!this.lost) this.#renewAtlas(this.#atlas.size); // the same letter can be from another font
    this.#drawn.clear();
    for (const [name, { address }] of this.#textures) if (address !== pictureAddress(`win/${name}`)) this.#load(name);
  }

  /** One of the windows' own pictures, without the words that are drawn as text. */
  #createSheet(name, image) {
    const gl = this.#gl;
    const texture = this.#createTexture(image);
    const { fill = [] } = PAINTED_WORDS[name] ?? {};
    if (!fill.length) return texture;
    const { width, height } = image;
    const context = el('canvas', { width, height }).getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    for (const [left, top, right, bottom] of fill) {
      const size = [right - left, bottom - top];
      const dots = new Uint8Array(fillFromSides(context.getImageData(left, top, ...size)).buffer);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, left, top, ...size, gl.RGBA, gl.UNSIGNED_BYTE, dots);
    }
    return texture;
  }

  /** The windows' own pictures repeat, some lit cells lie outside of 0 to 1 (0x349d00). Others are often made smaller. */
  #createTexture(image, { repeats = true } = {}) {
    const gl = this.#gl;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    const wrap = repeats ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, repeats ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR);
    if (!repeats) gl.generateMipmap(gl.TEXTURE_2D);
    return texture;
  }

  /** The texture of a picture inside a window. */
  #pictureTexture(image) {
    const texture = this.#pictures.get(image) ?? this.#createTexture(image, { repeats: false });
    this.#pictures.delete(image);
    this.#pictures.set(image, texture);
    return texture;
  }

  #forgetPictures() {
    const inUse = new Set(this.#batch.runs.map(({ texture }) => texture));
    for (const [image, texture] of this.#pictures) {
      if (this.#pictures.size <= PICTURES_KEPT) return;
      if (inUse.has(texture)) continue;
      this.#gl.deleteTexture(texture);
      this.#pictures.delete(image);
    }
  }

  /** A label as it is needed now, painted for the real pixels: `{ texture, left, top, width, height }`. */
  #labelArt(label, isLit) {
    const { word, style, size, spacing, align, tone } = label;
    const key = [word, style, size, spacing, align, tone, isLit].join('|');
    let art = this.#labels.get(key);
    if (!art) {
      const gl = this.#gl;
      const { image, left, top } = paintLabel(label, { isLit, ratio: this.#canvas.height / SCREEN.height, family: this.#family });
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      const texture = this.#createTexture(image, { repeats: false });
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      art = { texture, left, top, width: image.width, height: image.height };
    }
    this.#labels.delete(key);
    this.#labels.set(key, art);
    return art;
  }

  #forgetLabels(kept) {
    for (const [key, { texture }] of this.#labels) {
      if (this.#labels.size <= kept) return;
      this.#gl.deleteTexture(texture);
      this.#labels.delete(key);
    }
  }

  /** The font of the Japanese letters. */
  get #family() {
    return getComputedStyle(this.#canvas).getPropertyValue('--mincho') || 'serif';
  }

  #renewAtlas(size) {
    const gl = this.#gl;
    gl.deleteTexture(this.#letters);
    const texture = gl.createTexture();
    this.#letters = texture;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, size, size);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    this.#atlas = new GlyphAtlas({
      size,
      family: this.#family,
      upload: (x, y, width, height, bytes) => {
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, width, height, gl.RED, gl.UNSIGNED_BYTE, bytes);
      },
    });
  }

  /** The canvas gets as many pixels as it has on the screen. Gives false while it isn't shown. */
  #fit() {
    if (!this.#box) return false;
    const { contentRect, devicePixelContentBoxSize: exact } = this.#box;
    const ratio = Math.min(devicePixelRatio, HIGHEST_RATIO);
    let [width, height] = [Math.round(contentRect.width * ratio), Math.round(contentRect.height * ratio)];
    // The browser knows how it rounds. But some report plain CSS pixels here.
    if (exact && Math.abs(exact[0].inlineSize - width) <= 1 && Math.abs(exact[0].blockSize - height) <= 1) {
      [width, height] = [exact[0].inlineSize, exact[0].blockSize];
    }
    if (!width || !height) return false;
    if (this.#canvas.width !== width || this.#canvas.height !== height) {
      Object.assign(this.#canvas, { width, height }); // this wipes it
      this.#gl.viewport(0, 0, width, height);
      this.#drawn.clear();
      this.#forgetLabels(0);
    }
    return true;
  }

  /** `soft`: `{ level, z }`, how far what lies deeper than `z` goes out of focus, 0 to 1. For the pause of a fight. */
  draw(windows, soft = null) {
    if (this.lost || !this.#fit()) return;
    const parts = this.#collect(windows);
    if (!parts.length && !this.#drawn.length) return;
    // Room for letters runs out: throw away those that aren't needed any more. If that isn't enough, take more room.
    let { size } = this.#atlas;
    while (!this.#fill(parts, soft) && size <= ATLAS.last) {
      this.#renewAtlas(size);
      size *= 2;
    }
    if (this.#batch.equals(this.#drawn)) return;
    this.#paint();
    this.#forgetPictures();
    this.#forgetLabels(LABELS_KEPT);
    [this.#batch, this.#drawn] = [this.#drawn, this.#batch];
  }

  /** Everything that can be seen, farthest first. What lies equally deep keeps the order it comes in. */
  #collect(windows) {
    const parts = [];
    for (const window of windows) {
      if (!window.visible) continue;
      for (const mesh of window.meshes) {
        if (window.draws(mesh)) parts.push({ window, mesh, z: window.z + mesh.matrix[11] });
      }
      for (const label of window.labels) {
        const place = window.labelPlace(label);
        if (place?.alpha > 0) parts.push({ label, place, z: place.z });
      }
      for (const [id, area] of window.areas) {
        const place = area.lines.length ? window.textPlace(id) : null;
        if (place?.alpha > 0) parts.push({ area, place, z: place.z });
      }
      for (const picture of window.pictures) {
        const place = window.picturePlace(picture);
        if (place?.alpha > 0) parts.push({ picture, place, z: place.z });
      }
    }
    return parts.sort((a, b) => b.z - a.z);
  }

  /** Gives false if there was no room for all letters. */
  #fill(parts, soft) {
    const batch = this.#batch;
    batch.clear();
    const isSoft = soft?.level > 0;
    const sharp = isSoft ? parts.findIndex(({ z }) => z <= soft.z) : -1;
    const complete = parts.reduce((complete, part, i) => {
      if (i === sharp) batch.blur(soft.level);
      if (part.mesh) this.#addMesh(part);
      else if (part.picture) this.#addPicture(part);
      else if (part.label) this.#addLabel(part);
      else return this.#addText(part) && complete;
      return complete;
    }, true);
    if (isSoft && sharp < 0) batch.blur(soft.level); // the pause is gone, and all comes back from behind it
    return complete;
  }

  #addMesh({ window, mesh: { geometry, texture, adds, matrix: m }, mesh }) {
    const source = texture ? this.#textures.get(texture)?.texture : null;
    if (source === undefined) return; // still loading
    this.#batch.begin(source);
    const { positions, uvs: [uv], indices, colors } = geometry;
    const { x: right, y: below } = window.shift;
    const [a, b, c, d, e, f] = window.textureShift(mesh) ?? [1, 0, 0, 1, 0, 0];
    const { cell = 0, cut = null, color: tint = WHITE } = window.changeOf(mesh) ?? {};
    const [red, green, blue, alpha] = mesh.color.map((part, i) => part * tint[i]);
    const cutAt = cut && cutter(geometry, cut, m);
    for (const i of indices) {
      let [x, y, z] = [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
      let [u, v] = texture ? [uv[i * 2] + cell, uv[i * 2 + 1]] : [0, 0]; // parts without a picture have rubbish here
      if (cutAt) [x, u] = cutAt(x);
      const [r, g, l, o] = colors ? [0, 1, 2, 3].map((k) => colors[i * 4 + k] / 255) : WHITE;
      this.#batch.vertex(
        across(right - (x * m[0] + y * m[3] + z * m[6] + m[9])), down(below - (x * m[1] + y * m[4] + z * m[7] + m[10])),
        a * u + c * v + e, b * u + d * v + f, red * r, green * g, blue * l, alpha * o, texture ? TEXTURED : PLAIN, adds,
      );
    }
  }

  #addPicture({ picture: { image, shade = image ? 1 : 0 }, place: { left, top, width, height, alpha } }) {
    this.#batch.begin(image ? this.#pictureTexture(image.image) : null);
    this.#batch.rectangle(
      across(left), down(top), across(left + width), down(top + height), [0, 0, 1, 1], shade, shade, shade, alpha,
      image ? TEXTURED : PLAIN,
    );
  }

  #addLabel({ label, place: { x, y, scaleX, scaleY, tint, alpha, isLit } }) {
    const art = this.#labelArt(label, isLit);
    this.#batch.begin(art.texture);
    const { width, height } = this.#canvas;
    // Whole real pixels, so that it stays sharp.
    const left = Math.round((x * width) / SCREEN.width + art.left * scaleX);
    const top = Math.round((y * height) / SCREEN.height + art.top * scaleY);
    this.#batch.rectangle(
      (left / width) * 2 - 1, 1 - (top / height) * 2,
      ((left + art.width * scaleX) / width) * 2 - 1, 1 - ((top + art.height * scaleY) / height) * 2,
      [0, 0, 1, 1], ...tint, alpha, LABEL,
    );
  }

  #addText({ area, place }) {
    const { letters, complete } = this.#layOut(area);
    this.#batch.begin(this.#letters);
    const { width, height } = this.#canvas;
    const { size } = this.#atlas;
    // Whole real pixels, so that the letters stay sharp.
    const x = Math.round((place.x * width) / SCREEN.width);
    const y = Math.round((place.y * height) / SCREEN.height);
    for (const { left, top, glyph, line, index } of letters) {
      const [red, green, blue] = line.color ?? area.color;
      this.#batch.rectangle(
        ((x + left) / width) * 2 - 1, 1 - ((y + top) / height) * 2,
        ((x + left + glyph.width) / width) * 2 - 1, 1 - ((y + top + glyph.height) / height) * 2,
        [glyph.left / size, glyph.top / size, (glyph.left + glyph.width) / size, (glyph.top + glyph.height) / size],
        red * place.tint[0], green * place.tint[1], blue * place.tint[2],
        place.alpha * (area.letterAlphas ? area.letterAlphas[index] ?? 0 : 1), LETTER,
      );
    }
    return complete;
  }

  /** The letters of an area with their places in real pixels. Done again only if something about them has changed. */
  #layOut(area) {
    const { lines, size, line: pitch, align, block, squeeze, room } = area;
    const state = [this.#atlas, this.#canvas.width, this.#canvas.height, lines, size, pitch, align, block, squeeze, room];
    const known = this.#texts.get(area);
    if (known?.state.every((value, i) => value === state[i])) return known;
    const scaleX = this.#canvas.width / SCREEN.width;
    const scaleY = this.#canvas.height / SCREEN.height;
    const laid = { state, letters: [], complete: true };
    for (const { char, x, y, width, line, index } of layOut(area)) {
      const glyph = this.#atlas.get(char, width * scaleX, size * scaleY);
      if (!glyph) {
        laid.complete = false;
        continue;
      }
      const [left, top] = [Math.round(x * scaleX) - glyph.margin, Math.round(y * scaleY) - glyph.margin];
      laid.letters.push({ glyph, line, left, top, index });
    }
    this.#texts.set(area, laid);
    return laid;
  }

  #paint() {
    const gl = this.#gl;
    const { words, length, soft } = this.#batch;
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!length) return;
    gl.bufferData(gl.ARRAY_BUFFER, words, gl.DYNAMIC_DRAW, 0, length * WORDS);
    if (soft.end) this.#paintSoft(soft);
    this.#paintRuns(soft.end, length);
  }

  #paintRuns(from, to) {
    const gl = this.#gl;
    const { runs, length } = this.#batch;
    runs.forEach(({ texture, first }, i) => {
      const end = runs[i + 1]?.first ?? length;
      if (first < from || end > to || first === end) return;
      gl.bindTexture(gl.TEXTURE_2D, texture ?? this.#letters);
      gl.drawArrays(gl.TRIANGLES, first, end - first);
    });
  }

  #paintSoft({ level, end }) {
    const gl = this.#gl;
    const { windows, soften } = this.#programs;
    const { frame, texture } = this.#openBelow();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.#paintRuns(0, end);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(soften);
    gl.uniform1f(gl.getUniformLocation(soften, 'strength'), level);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.useProgram(windows);
  }

  /** As big as the canvas. */
  #openBelow() {
    const gl = this.#gl;
    const { width, height } = this.#canvas;
    if (this.#below?.width === width && this.#below.height === height) return this.#below;
    if (this.#below) {
      gl.deleteTexture(this.#below.texture);
      gl.deleteFramebuffer(this.#below.frame);
    }
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    this.#below = { frame, texture, width, height };
    return this.#below;
  }
}
