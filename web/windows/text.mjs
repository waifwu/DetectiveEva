// Text in the windows: every letter on the original's fixed grid, drawn once for each size into one big
// picture (`GlyphAtlas`), from which the graphics card copies it pixel by pixel. Latin letters of the English
// translation take the room their font gives them.

import { LATIN_FONT } from '../../engine/latin.mjs';
import { LATIN_SIZE, isLatin, letterWidth, textWidth } from '../../engine/letters.mjs';

/**
 * The letters of the original (`d/font/font.dat`, 32x32 dots) fill 28 dots, and their strokes are even and a little
 * heavier than a normal Mincho. The outline brings a normal one to the same amount of ink. The bold one has a third more.
 */
const LOOK = { weight: 400, size: 0.94, baseline: 0.857, outline: 0.02 };
/** The same for Latin letters, which stand on the same line. */
const LATIN_LOOK = { ...LOOK, size: LATIN_SIZE, outline: 0.012 };
const SHIFTED = { '“': 1, '‘': 1, '”': 0, '’': 0 }; // narrow in our fonts: they stay at their word

/**
 * Puts the letters of a text area on the grid: `{ char, x, y, width, line, index }`, counted from the area's
 * place in pixels of the 640x480 picture. `width` is that of the letter's cell. Blanks are left out, but `index` counts them.
 * A line that is wider than `room` is pressed together.
 */
export function layOut({ lines, size, line: pitch, align, block, squeeze: usual, room = Infinity }) {
  const letters = [];
  let index = 0;
  lines.forEach((line, row) => {
    const natural = textWidth(line.text, size);
    const squeeze = Math.min(usual, room / natural);
    const width = natural * squeeze;
    let x = { left: 0, center: -width / 2, right: -width }[align];
    let y = row * pitch;
    if (align === 'center') y -= size / 2; // 0x34a3d0
    if (block) y -= (lines.length / 2) * pitch; // 0x34a4e0
    for (const char of line.text) {
      const cell = letterWidth(char, size) * squeeze;
      if (char.trim()) letters.push({ char, x, y, width: cell, line, index });
      index += 1;
      x += cell;
    }
  });
  return letters;
}

const MARGIN = 0.1; // letters may stick out of their cell by this much

/** One square picture with all letters in use. `upload(x, y, width, height, bytes)` gets each new one: one byte per dot. */
export class GlyphAtlas {
  #family;
  #upload;
  #canvas = document.createElement('canvas');
  #context = this.#canvas.getContext('2d', { willReadFrequently: true });
  #glyphs = new Map();
  #shelves = [];
  #bottom = 0;

  constructor({ size, family, upload }) {
    this.size = size;
    this.#family = family;
    this.#upload = upload;
  }

  /**
   * A letter for a cell of this size in real pixels: `{ left, top, width, height, margin }`, where it lies
   * in the picture, with a margin around the cell. Null if there is no room left.
   */
  get(char, cellWidth, cellHeight) {
    const key = `${char} ${cellWidth.toFixed(2)} ${cellHeight.toFixed(2)}`;
    if (!this.#glyphs.has(key)) {
      const margin = Math.ceil(cellHeight * MARGIN) + 1;
      const glyph = this.#place(Math.ceil(cellWidth) + 2 * margin, Math.ceil(cellHeight) + 2 * margin);
      if (!glyph) return null;
      glyph.margin = margin;
      this.#draw(char, cellWidth, cellHeight, glyph);
      this.#glyphs.set(key, glyph);
    }
    return this.#glyphs.get(key);
  }

  /** Letters of one height stand in a row. */
  #place(width, height) {
    let shelf = this.#shelves.find((one) => one.height === height && one.right + width <= this.size);
    if (!shelf) {
      if (this.#bottom + height > this.size || width > this.size) return null;
      shelf = { top: this.#bottom, height, right: 0 };
      this.#bottom += height;
      this.#shelves.push(shelf);
    }
    const glyph = { left: shelf.right, top: shelf.top, width, height };
    shelf.right += width;
    return glyph;
  }

  #draw(char, cellWidth, cellHeight, { left, top, width, height, margin }) {
    if (this.#canvas.width < width || this.#canvas.height < height) {
      this.#canvas.width = Math.max(this.#canvas.width, width);
      this.#canvas.height = Math.max(this.#canvas.height, height);
    }
    const pen = this.#context;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, width, height);
    const look = isLatin(char) ? LATIN_LOOK : LOOK;
    pen.font = `${look.weight} ${cellHeight * look.size}px ${isLatin(char) ? LATIN_FONT : this.#family}`;
    pen.lineWidth = cellHeight * look.outline;
    pen.lineJoin = 'round';
    pen.fillStyle = '#fff';
    pen.strokeStyle = '#fff';
    const cell = letterWidth(char, cellHeight);
    const natural = pen.measureText(char).width;
    const fit = Math.min(1, cell / natural);
    const start = (cell - natural * fit) * (SHIFTED[char] ?? 0.5);
    const squeeze = cellWidth / cell;
    pen.setTransform(fit * squeeze, 0, 0, 1, margin + start * squeeze, margin + cellHeight * look.baseline);
    pen.fillText(char, 0, 0);
    pen.strokeText(char, 0, 0);
    const { data } = pen.getImageData(0, 0, width, height);
    const bytes = new Uint8Array(width * height);
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = data[i * 4 + 3];
    this.#upload(left, top, width, height, bytes);
  }
}
