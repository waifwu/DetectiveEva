// What is on screen: picture, characters, fades, bars, shake. This holds state
// and timing only; the browser draws it and the test runner just steps it.
//
// Positions follow the original: x grows to the LEFT, y grows UP, and 0,0 is
// the middle of the 640x480 screen. Times are frames at 60 per second. `dt` is
// how many frames have gone by: 1, or less in slow motion.

import { threeDigits } from './digits.mjs';
import { Shake } from './spring.mjs';

/** A number that moves to its target in a straight line. */
export class Tween {
  constructor(value) {
    this.value = value;
    this.set(value);
  }

  set(value) {
    this.value = value;
    this.from = value;
    this.to = value;
    this.time = 0;
    this.length = 0;
  }

  go(to, length) {
    if (!(length > 0)) {
      this.set(to);
      return;
    }
    this.from = this.value;
    this.to = to;
    this.time = 0;
    this.length = length;
  }

  get busy() {
    return this.time < this.length;
  }

  /** From 0 at the start of a movement to 1 at its end. */
  get progress() {
    return this.busy ? this.time / this.length : 1;
  }

  update(dt = 1) {
    if (!this.busy) return;
    this.time += dt;
    this.value = this.busy ? this.from + (this.to - this.from) * this.progress : this.to;
  }

  finish() {
    this.set(this.to);
  }
}

const COLORS = { black: [0, 0, 0], white: [255, 255, 255], red: [255, 0, 0] };

/** The full-screen fader. Its colour changes along with its strength (0x281690, 0x2818f0). */
class Cover {
  constructor() {
    this.level = new Tween(1);
    this.closed = true;
    this.name = 'black';
    this.from = COLORS.black;
  }

  close(name, time) {
    this.closed = true;
    this.#go(name, 1, time);
  }

  open(name, time) {
    this.closed = false;
    this.#go(name, 0, time);
  }

  #go(name, level, time) {
    this.from = this.level.value ? this.#mix() : COLORS[name];
    this.name = name;
    this.level.go(level, time);
  }

  #mix() {
    const { progress } = this.level;
    return COLORS[this.name].map((to, i) => this.from[i] + (to - this.from[i]) * progress);
  }

  /** The colour of now, as CSS. */
  get color() {
    return `rgb(${this.#mix().map(Math.round).join(' ')})`;
  }
}

/**
 * One image that can change to another: at once, by crossfade, or by fading out then in.
 * An image the disc doesn't have counts as loaded and shows nothing, as in the original (0x3538c0).
 */
class Layer {
  constructor() {
    this.image = null;
    this.alpha = new Tween(1);
    this.level = 1; // where alpha ends up, also for an image that is still loading
    this.old = null;
    this.oldAlpha = 0;
    this.next = null;
  }

  /** `how`: 'instant', 'cross' (new over old), 'swap' (old fades as new appears), 'step'. */
  change(image, how, time) {
    this.level = 1;
    this.next = { image, how: image || how === 'instant' ? how : 'step', time, leaving: false };
    this.update(0);
  }

  fade(to, time) {
    this.level = to;
    this.alpha.go(to, time);
  }

  get busy() {
    return this.next !== null || this.alpha.busy;
  }

  update(dt = 1) {
    const { next } = this;
    if (next && next.image && !next.image.ready) return;
    if (next?.how === 'step' && !next.leaving && this.image) {
      next.leaving = true;
      this.alpha.go(0, next.time);
    } else if (next && (!next.leaving || !this.alpha.busy)) {
      this.#swap(next);
    }
    if (dt) this.alpha.update(dt);
    if (!this.alpha.busy && !this.next) this.old = null;
    else if (this.old && this.fadesOld) this.old.alpha = this.oldAlpha * (1 - this.alpha.value);
  }

  finish() {
    if (this.next) {
      this.image = this.next.image;
      this.alpha.set(this.level);
      this.next = null;
    }
    this.alpha.finish();
    this.old = null;
  }

  #swap({ image, how, time }) {
    this.next = null;
    this.old = null;
    this.fadesOld = how === 'swap';
    if (this.image && (how === 'cross' || how === 'swap')) {
      this.oldAlpha = this.alpha.value;
      this.old = { image: this.image, alpha: this.oldAlpha };
    }
    this.image = image;
    this.alpha.set(how === 'instant' ? this.level : 0);
    if (how !== 'instant') this.alpha.go(this.level, image ? time : 0);
  }
}

const SIDES = { L: 160, C: 0, R: -160, LL: 640, RR: -640 };
const NAMES = [
  '', 'シンジ', 'レイ', 'アスカ', 'カヲル', 'ミサト', 'リツコ', '加持', '碇', '冬月', '日向', '青葉', 'マヤ',
  'ケンスケ', 'ヒカリ', 'トウジ', 'サツキ', 'マミコ', 'アオイ', 'カエデ', 'ペンペン', 'キール', 'オオイズミ市長徳さん',
];
const HIDE_TIME = 30;
const BARS_TIME = 6; // 0x2c7b20

/** A character portrait (`chr`), evidence picture (`itm`) or loose picture (`obj`). */
class Sprite {
  constructor(kind, id, name) {
    this.kind = kind;
    this.id = id;
    this.name = name || (kind === 'chr' ? NAMES[id] ?? '' : '');
    this.pose = 0;
    this.side = '';
    this.auto = true; // appears by itself when this character speaks
    this.visible = false;
    this.leaving = false;
    this.erasing = null; // frames since the picture began to come apart, pixel by pixel
    this.x = new Tween(0);
    this.y = new Tween(kind === 'chr' ? -174 : 0);
    this.layer = new Layer();
  }

  get busy() {
    return this.layer.busy || this.x.busy || this.y.busy;
  }
}

/** The file of a background, or of an event picture from 1000 on. */
export const picturePath = (id) =>
  id >= 1000 ? `cg/${threeDigits(id - 1000)}` : `bg/${threeDigits(id)}`;

function spritePath({ kind, id }, pose) {
  if (kind === 'chr') return `std/${threeDigits(id)}/${threeDigits(pose)}`;
  if (kind === 'itm') return `itm/${threeDigits(id)}`;
  return picturePath(id);
}

export class Stage {
  /** `picture(path)` gives `{ready, missing, width, height}`, filled in once loaded. */
  constructor(picture) {
    this.loadPicture = picture;
    this.reset();
  }

  reset() {
    this.pictureId = 0;
    this.picture = new Layer();
    this.pictureBack = false; // behind the 3D scene instead of over it
    this.pictureShift = 32; // pictures shorter than the screen sit this much higher
    this.panX = new Tween(0);
    this.panY = new Tween(0);
    this.scale = new Tween(1);
    this.spin = new Tween(0);
    this.angle = 0;
    this.throughBlack = null;
    this.cover = new Cover();
    this.sprites = [];
    this.current = null;
    this.barsIn = false;
    this.barsAuto = true;
    this.bars = new Tween(0);
    this.subtitle = '';
    this.place = { text: '', visible: false };
    this.shake = new Shake(); // `offset` moves the picture and the characters, not the bars (0x2c70a0, 0x2c5860)
  }

  update(dt = 1) {
    this.#updateThroughBlack();
    this.picture.update(dt);
    this.cover.level.update(dt);
    for (const tween of [this.panX, this.panY, this.scale, this.spin, this.bars]) tween.update(dt);
    this.angle = (this.angle + this.spin.value) % 360;
    for (const sprite of this.sprites) {
      sprite.x.update(dt);
      sprite.y.update(dt);
      sprite.layer.update(dt);
      if (sprite.erasing !== null) sprite.erasing += dt;
    }
    this.sprites = this.sprites.filter((s) => !(s.leaving && !s.layer.busy));
    this.shake.update(dt);
    if (this.barsAuto) this.#updateBars();
  }

  /** Jumps every movement to its end. */
  finish() {
    for (let i = 0; this.throughBlack && i < 4; i += 1) {
      this.cover.level.finish();
      this.picture.finish();
      this.#updateThroughBlack();
    }
    this.picture.finish();
    this.cover.level.finish();
    for (const tween of [this.panX, this.panY, this.scale, this.spin, this.bars]) tween.finish();
    for (const sprite of this.sprites) {
      sprite.x.finish();
      sprite.y.finish();
      sprite.layer.finish();
      if (sprite.erasing !== null) sprite.erasing = Infinity;
    }
    this.sprites = this.sprites.filter((s) => !s.leaving);
    this.shake.stop();
    if (this.barsAuto) this.#updateBars();
  }

  // Picture

  get pictureBusy() {
    return this.throughBlack !== null || this.picture.busy || this.panX.busy || this.panY.busy;
  }

  /**
   * `how`: 'black' (the usual change), 'instant', 'cross', 'step' or 'load'. The others than
   * 'black' and 'load' also open the fader, in the colour it was closed with (0x2c77b0).
   */
  showPicture(id, how, time, back = false) {
    if (id === this.pictureId) return false;
    this.pictureBack = back;
    const image = id ? this.loadPicture(picturePath(id)) : null;
    if (how === 'black') {
      const half = time * 0.5;
      if (!this.cover.closed) this.close('black', this.pictureId ? half : 0);
      this.throughBlack = { image, half, step: 0 };
    } else if (how !== 'load') {
      this.throughBlack = null;
      this.picture.change(image, how, time);
      this.open(time, this.cover.name);
    }
    this.pictureId = id;
    return true;
  }

  pan(x, y, time) {
    if (x !== undefined) this.panX.go(x, time);
    if (y !== undefined) this.panY.go(y, time);
  }

  #updateThroughBlack() {
    const change = this.throughBlack;
    if (!change) return;
    if (change.step === 0) {
      if (this.cover.level.busy) return;
      this.picture.change(change.image, 'instant', 0);
      change.step = 1;
    }
    if (change.step === 1) {
      if (this.picture.busy) return;
      if (change.image) this.open(change.half, this.cover.name);
      change.step = 2;
    } else if (!this.cover.level.busy) {
      this.throughBlack = null;
    }
  }

  // Full-screen fade

  close(color, time) {
    this.cover.close(color, time);
  }

  /** `color` is what it turns to while it opens. */
  open(time, color = 'black') {
    this.cover.open(color, time);
  }

  // Characters and objects

  find(kind, id) {
    return this.sprites.find((s) => s.kind === kind && s.id === id && !s.leaving) ?? null;
  }

  add(kind, id, name) {
    const sprite = new Sprite(kind, id, name);
    this.sprites.push(sprite);
    return sprite;
  }

  /** Makes the character with this name the current one, or none. */
  pickSpeaker(name) {
    this.current = (name && this.sprites.find((s) => s.name === name && !s.leaving)) || null;
  }

  setPose(sprite, pose, time) {
    if (sprite.pose === pose) return;
    sprite.pose = pose;
    sprite.erasing = null;
    sprite.layer.change(pose ? this.loadPicture(spritePath(sprite, pose)) : null, 'swap', time);
    sprite.visible = true;
    this.#clearSide(sprite);
  }

  setSide(sprite, side, time) {
    if (sprite.side === side) return;
    sprite.side = side;
    sprite.x.go(SIDES[side], sprite.visible ? time : 0);
    this.#clearSide(sprite);
  }

  setX(sprite, x, time) {
    sprite.side = '';
    sprite.x.go(x, sprite.visible ? time : 0);
  }

  setY(sprite, y, time) {
    sprite.side = '';
    sprite.y.go(y, sprite.visible ? time : 0);
  }

  setVisible(sprite, visible, time) {
    if (sprite.visible === visible) return;
    sprite.visible = visible;
    sprite.layer.fade(visible ? 1 : 0, time);
    this.#clearSide(sprite);
  }

  /** Fades everyone out and removes them. */
  removeAll(time) {
    for (const sprite of this.sprites) {
      sprite.layer.change(null, 'step', time);
      sprite.leaving = true;
    }
    this.current = null;
  }

  dropAll() {
    this.sprites = [];
    this.current = null;
  }

  /** Two automatic characters can't share a side, and nobody shares with the middle. */
  #clearSide(sprite) {
    const { side } = sprite;
    if (!sprite.visible || !sprite.auto || !'LCR'.includes(side) || !side) return;
    for (const other of this.sprites) {
      const clashes = other.side === side || other.side === 'C' || (side === 'C' && 'LR'.includes(other.side));
      if (other !== sprite && other.auto && other.visible && other.side && clashes) {
        other.visible = false;
        other.layer.fade(0, HIDE_TIME);
      }
    }
  }

  // Black bars above and below the picture

  setBars(on) {
    if (this.barsIn === on) return;
    this.barsIn = on;
    this.bars.go(on ? 1 : 0, BARS_TIME);
  }

  #updateBars() {
    const anyone = this.sprites.some((s) => s.visible);
    if (!this.barsIn) {
      if (anyone) this.setBars(true);
    } else if (this.picture.image?.height >= 480 && !anyone && !this.sprites.some((s) => s.layer.busy)) {
      this.setBars(false);
    }
  }

  // Saving

  save() {
    return {
      picture: this.pictureId,
      shift: this.pictureShift,
      pan: [this.panX.to, this.panY.to],
      scale: this.scale.to,
      cover: this.cover.closed ? this.cover.name : null,
      bars: [this.barsIn, this.barsAuto],
      subtitle: this.subtitle,
      place: { ...this.place },
      sprites: this.sprites.filter((s) => !s.leaving).map((s) => ({
        kind: s.kind, id: s.id, name: s.name, pose: s.pose, side: s.side, auto: s.auto, visible: s.visible,
        x: s.x.to, y: s.y.to, current: s === this.current, erased: s.erasing !== null,
      })),
    };
  }

  load(state) {
    this.reset();
    if (state.picture) this.showPicture(state.picture, 'instant', 0);
    this.pictureShift = state.shift;
    this.panX.set(state.pan[0]);
    this.panY.set(state.pan[1]);
    this.scale.set(state.scale);
    if (state.cover) this.close(state.cover, 0);
    else this.open(0);
    for (const saved of state.sprites) {
      const sprite = this.add(saved.kind, saved.id, saved.name);
      sprite.auto = saved.auto;
      sprite.side = saved.side;
      sprite.x.set(saved.x);
      sprite.y.set(saved.y);
      sprite.pose = saved.pose;
      if (saved.pose) sprite.layer.change(this.loadPicture(spritePath(sprite, saved.pose)), 'instant', 0);
      sprite.visible = saved.visible;
      if (!saved.visible) sprite.layer.fade(0, 0);
      if (saved.erased) sprite.erasing = Infinity;
      if (saved.current) this.current = sprite;
    }
    [this.barsIn, this.barsAuto] = state.bars;
    this.bars.set(this.barsIn ? 1 : 0);
    this.subtitle = state.subtitle;
    this.place = { ...state.place };
  }
}
