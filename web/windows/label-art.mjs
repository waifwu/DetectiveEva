// How the labels of the menus are painted (engine/window-labels.mjs): each as a picture for exactly the pixels it gets on
// the screen, with the shadow, the glow and the shades that the words in the original's pictures have.

import { LATIN_FONT } from '../../engine/latin.mjs';
import { t } from '../../engine/translation.mjs';
import { el } from '../dom.mjs';

const SANS = 'Arial, Helvetica, "Liberation Sans", sans-serif';
/** From the middle of the letters down to their line, in parts of their size: half a capital, or half a Japanese letter. */
const LINE = { latin: 0.33, japanese: 0.375 };
/** The letters of the original are heavier than a bold Mincho. */
const OUTLINE = 0.03;

const WHITE = '#fff';
const SOFT = { color: '#000', blur: 2, offset: 1, times: 2 };
const glow = (color, blur = 4) => ({ color, blur, offset: 0, times: 3 });

/**
 * By the style of a label, plain and lit. `ink`: a colour, or two from the top of the letters to their line. `halo`: what
 * lies around them, `times` over each other. `haze`: a light behind the whole word. All in pixels of the 640x480 picture.
 */
const LOOKS = {
  title: [{ ink: WHITE, halo: { ...SOFT, times: 3 } }, { ink: WHITE, halo: glow('#1b9fd0'), haze: { width: 192, height: 42 } }],
  value: [{ ink: WHITE, halo: SOFT }, { ink: WHITE, halo: glow('#3a9dc0') }],
  name: [{ ink: ['#a89d8b', '#efe6d2'], halo: { ...SOFT, times: 3 } }, { ink: ['#fffdf6', '#fff3d6'], halo: glow('#a58a55') }],
  volume: [{ ink: WHITE, halo: SOFT }, { ink: WHITE, halo: glow('#1f9c80') }],
  answer: [{ ink: WHITE, halo: SOFT }, { ink: WHITE, halo: glow('#1f9c80') }],
  command: [{ ink: WHITE, halo: { ...SOFT, blur: 3, times: 3 } }, { ink: WHITE, halo: glow('#2f93bd', 5) }],
  question: [{ ink: WHITE, halo: SOFT }],
  panel: [{ ink: WHITE, halo: { ...SOFT, blur: 3, offset: 1.5 } }],
  hint: [{ ink: WHITE, halo: SOFT }],
  key: [{ ink: '#a5e6f6', halo: SOFT }],
  rights: [{ ink: '#e6e6e6', halo: SOFT }],
  tab: [{ ink: '#1d4968', halo: glow('#f3ead2', 3) }],
  /** A lit button is bright, and its word has the `tone` of the button. */
  button: [{ ink: WHITE, halo: SOFT }, { ink: null }],
};

/** Which font has all of a word: that of the English texts, unless there is a Japanese letter in it. */
const fontOf = (style, text, family) => (style === 'rights' ? SANS : /^[\u0020-\u00ff’]*$/.test(text) ? LATIN_FONT : family);

function inkOf(context, { ink }, tone, top, bottom) {
  if (!Array.isArray(ink)) return ink ?? tone;
  const shades = context.createLinearGradient(0, top, 0, bottom);
  ink.forEach((color, i) => shades.addColorStop(i / (ink.length - 1), color));
  return shades;
}

function paintHaze(context, { width, height }, x, y, ratio) {
  const haze = context.createRadialGradient(0, 0, 0, 0, 0, 1);
  for (const [at, alpha] of [[0, 0.5], [0.6, 0.35], [1, 0]]) haze.addColorStop(at, `rgb(160 215 215 / ${alpha})`);
  context.save();
  context.translate(x, y);
  context.scale((width / 2) * ratio, (height / 2) * ratio);
  context.fillStyle = haze;
  context.fillRect(-1, -1, 2, 2);
  context.restore();
}

/**
 * Paints a label. `ratio`: real pixels for each one of the 640x480 picture. `family`: the font of Japanese letters. Gives
 * `{ image, left, top }`: a canvas, and where its corner is, in real pixels from the place of the label.
 */
export function paintLabel({ word, style, size, spacing, align, tone }, { isLit, ratio, family }) {
  const text = t(word);
  const looks = LOOKS[style];
  const look = looks[isLit ? looks.length - 1 : 0];
  const { halo, haze } = look;
  const font = fontOf(style, text, family);
  const isJapanese = font === family;
  const type = {
    font: `bold ${size * ratio}px ${font}`, letterSpacing: `${spacing * ratio}px`, lineJoin: 'round', lineWidth: size * OUTLINE * ratio,
  };

  const image = el('canvas', {});
  const context = Object.assign(image.getContext('2d'), type);
  const measure = context.measureText(text);
  const width = measure.width - spacing * ratio;
  const rim = Math.ceil((halo ? halo.blur + halo.offset : 0) * ratio) + 2;
  const [across, up] = [Math.max(width, (haze?.width ?? 0) * ratio), Math.max(size, haze?.height ?? 0) * ratio];
  // Letters start at a whole pixel, in the picture as on the screen.
  const start = Math.ceil((across - width) / 2) + rim;
  const middle = Math.ceil(up / 2) + rim;
  Object.assign(image, { width: start * 2 + Math.ceil(width), height: middle * 2 });
  Object.assign(context, type); // a new size makes the canvas forget
  const line = middle + Math.round(size * (isJapanese ? LINE.japanese : LINE.latin) * ratio);

  const write = (x) => {
    context.fillText(text, x, line);
    if (isJapanese) context.strokeText(text, x, line);
  };
  if (haze) paintHaze(context, haze, start + width / 2, middle, ratio);
  if (halo) {
    // It comes without the word, which lies outside then, so that it can get dense and the word stays sharp.
    const outside = image.width;
    const offset = halo.offset * ratio;
    Object.assign(context, { shadowColor: halo.color, shadowBlur: halo.blur * ratio, shadowOffsetX: outside + offset, shadowOffsetY: offset });
    for (let i = 0; i < halo.times; i += 1) write(start - outside);
    context.shadowColor = 'transparent';
  }
  const ink = inkOf(context, look, tone, line - size * 0.68 * ratio, line);
  Object.assign(context, { fillStyle: ink, strokeStyle: ink });
  write(start);
  return { image, left: -start - (align === 'left' ? 0 : Math.round(width / 2)), top: -middle };
}
