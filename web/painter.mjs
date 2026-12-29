// Draws the stage on a canvas. The game's screen is 640x480 with 0,0 in the
// middle, x growing left and y growing up; `Painter` turns that into pixels.

import { LATIN_FONT } from '../engine/latin.mjs';
import { isTranslated, pictureAddress } from '../engine/translation.mjs';
import { Sheet } from './sheet.mjs';

const WIDTH = 640;
const HEIGHT = 480;
const TOP_BAR = 34;
const BOTTOM_BAR = 98;
const SPRITE_SHIFT = 32; // everything on top of the picture sits this much higher (0x2c60c0)
// The part of a sprite that its position gives: feet, middle, or top left corner.
const ANCHOR = { chr: [0.5, 1], itm: [0.5, 0.5], obj: [0, 0] };
const DEPTH = ['obj', 'chr', 'itm']; // from the back to the front (0x2c4930)

// The magnifying glass in the game's window art: plain, and with a red mark.
const GLASS = { plain: [436, 2, 68, 66, 24, 25], found: [436, 70, 68, 68, 22, 25] };

// A portrait that comes apart loses this many pixels a frame. They are picked blindly, so
// fewer are hit once little is left, and the last few go together (0x2c54a0).
const ERASE = { most: 200, tries: 5000, rest: 1000 };

const calm = matchMedia('(prefers-reduced-motion: reduce)');

export class Painter {
  constructor(canvas) {
    const context = canvas.getContext('2d', { alpha: false });
    context.imageSmoothingQuality = 'high';
    this.sheet = new Sheet(context);
    this.context = this.sheet.pen;
    this.lettering = getComputedStyle(canvas).fontFamily;
    this.zoom = canvas.width / WIDTH;
    this.icons = new Image();
    this.icons.src = pictureAddress('win/008');
    this.remains = new WeakMap(); // of sprites that are coming apart
    this.moves = false; // one of those has lost some more
  }

  /**
   * `view` is a canvas with the 3D picture, for between the picture shown with `back` and the rest (0x2ca2d0). `isNew`:
   * it has been drawn on since the last time.
   */
  draw(stage, cursor = null, view = null, isNew = view !== null) {
    const { context: c } = this;
    this.#wipe();
    if (stage.pictureBack) this.#picture(c, stage);
    if (view) c.drawImage(view, 0, 0, WIDTH, HEIGHT);
    if (!stage.pictureBack) this.#picture(c, stage);
    this.#bars(stage.bars.value);
    c.save();
    this.#shake(c, stage);
    for (const kind of DEPTH) {
      for (const sprite of stage.sprites) if (sprite.kind === kind) this.#sprite(sprite);
    }
    c.restore();

    this.#cover(stage.cover);
    if (cursor) this.#glass(cursor);
    this.sheet.show({ isNew: isNew || this.moves });
    this.moves = false;
  }

  /**
   * The picture behind the 3D by itself, or null without one. The 3D view takes it in, because the
   * original's filters treat it too.
   */
  behind(stage) {
    const { pictureBack, picture } = stage;
    if (!pictureBack || !(picture.image || picture.old)) return null;
    this.back ??= new OffscreenCanvas(WIDTH, HEIGHT).getContext('2d', { alpha: false });
    const c = this.back;
    c.fillStyle = 'black';
    c.fillRect(0, 0, WIDTH, HEIGHT);
    this.#picture(c, stage);
    return c.canvas;
  }

  /** One still picture, for the gallery. A tall one shows the part `down` pixels from its top, a low one is in the middle. */
  drawStill({ image, width, height }, down = 0) {
    this.#wipe();
    if (width) this.context.drawImage(image, 0, Math.max(0, Math.floor((HEIGHT - height) / 2)) - down);
    this.sheet.show();
  }

  /** `view` as for `draw`. */
  drawRoll({ pictures, lines, lastLine, shade, cover }, view = null) {
    const { context: c } = this;
    this.#wipe();
    if (view) c.drawImage(view, 0, 0, WIDTH, HEIGHT);
    this.#cover({ color: 'black', level: { value: shade } });
    for (const { image: handle, x, y, width, height, alpha } of pictures) {
      if (!handle.width || alpha <= 0) continue;
      c.globalAlpha = alpha;
      c.drawImage(handle.image, x, y, width, height);
    }
    c.textBaseline = 'top';
    for (const { text, size, color, x, y, align, alpha } of lastLine ? [...lines, lastLine] : lines) {
      c.globalAlpha = Math.max(0, alpha);
      c.font = isTranslated() ? `${size}px ${LATIN_FONT}` : `600 ${size}px ${this.lettering}`;
      c.textAlign = align;
      c.fillStyle = color;
      c.fillText(text, x, y);
    }
    this.#cover(cover);
    this.sheet.show({ isNew: true }); // the font of the lines may have come
  }

  #wipe() {
    const { context: c } = this;
    c.setTransform(this.zoom, 0, 0, this.zoom, 0, 0);
    c.globalAlpha = 1;
    c.fillStyle = 'black';
    c.fillRect(0, 0, WIDTH, HEIGHT);
  }

  #cover({ color, level }) {
    const { context: c } = this;
    c.globalAlpha = level.value;
    c.fillStyle = color;
    c.fillRect(0, 0, WIDTH, HEIGHT);
    c.globalAlpha = 1;
  }

  /** The quake moves the picture and the sprites, not the 3D or the bars (0x2c9b80, 0x2c70a0). */
  #shake(c, { shake: { offset: [x, y] } }) {
    if (!calm.matches) c.translate(-x, -y);
  }

  #picture(c, stage) {
    const { picture, pictureShift, panX, panY, scale, angle } = stage;
    this.#layer(c, picture, (handle) => {
      const shift = handle.height < HEIGHT ? pictureShift : 0;
      c.save();
      this.#shake(c, stage);
      c.translate(WIDTH / 2 - panX.value, HEIGHT / 2 - panY.value - shift);
      c.rotate((-angle * Math.PI) / 180);
      c.scale(scale.value, scale.value);
      c.drawImage(handle.image, -handle.width / 2, -handle.height / 2);
      c.restore();
    });
  }

  #bars(level) {
    if (level <= 0) return;
    const { context: c } = this;
    c.fillStyle = 'black';
    c.fillRect(0, 0, WIDTH, TOP_BAR * level);
    c.fillRect(0, HEIGHT - BOTTOM_BAR * level, WIDTH, BOTTOM_BAR * level);
  }

  #sprite(sprite) {
    const { kind, x, y, layer, erasing } = sprite;
    if (erasing === Infinity) return;
    const [across, down] = ANCHOR[kind];
    this.#layer(this.context, layer, (handle) => {
      const left = WIDTH / 2 - x.value - handle.width * across;
      const top = HEIGHT / 2 - y.value - SPRITE_SHIFT - handle.height * down;
      this.context.drawImage(erasing === null ? handle.image : this.#remainsOf(sprite, handle), left, top);
    });
  }

  #remainsOf(sprite, { image, width, height }) {
    let state = this.remains.get(sprite);
    if (!state) {
      const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, width, height);
      const left = [];
      for (let i = 3; i < pixels.data.length; i += 4) if (pixels.data[i]) left.push(i);
      state = { context, pixels, left, frame: 0 };
      this.remains.set(sprite, state);
    }
    const { context, pixels, left } = state;
    for (; state.frame < sprite.erasing && left.length; state.frame += 1) {
      this.moves = true;
      const hits = Math.round((ERASE.tries * left.length) / (width * height));
      let count = left.length < ERASE.rest ? left.length : Math.min(ERASE.most, hits);
      for (; count > 0; count -= 1) {
        const at = Math.floor(Math.random() * left.length);
        pixels.data[left[at]] = 0;
        left[at] = left.at(-1);
        left.pop();
      }
    }
    context.putImageData(pixels, 0, 0);
    return context.canvas;
  }

  #layer(c, { old, image, alpha }, paint) {
    for (const [handle, level] of [[old?.image, old?.alpha], [image, alpha.value]]) {
      if (!handle?.width || level <= 0) continue;
      c.globalAlpha = Math.min(1, level);
      paint(handle);
    }
    c.globalAlpha = 1;
  }

  #glass({ x, y, found }) {
    if (!this.icons.naturalWidth) return;
    const [left, top, width, height, lensX, lensY] = found ? GLASS.found : GLASS.plain;
    this.context.drawImage(this.icons, left, top, width, height, x - lensX, y - lensY, width, height);
  }
}
