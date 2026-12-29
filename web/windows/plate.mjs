// The plate for names, window 011, made as small as a button and with a word on it: for the way back, and for the keys
// in the help. In the original both are buttons of the pad.

import { isTranslated } from '../../engine/translation.mjs';

/** Its number, for `openWindow` and for loading its files early. */
export const PLATE = 11;

const NODE = 100;
const OTHER_NODE = 101; // the same plate at the left
const TEXT = 300;
/** Where its middle is and how big it is in its file. */
const FILE = { x: 491, y: 326, width: 224, height: 50 };

/** Turns an open window 011 into such a plate. `x` and `y` are its middle, `size` is that of the letters. */
export function shapePlate(window, { text, x, y, width, height, size }) {
  window.shift = { x: x - FILE.x, y: y - FILE.y };
  window.moveNode(NODE, { scaleX: width / FILE.width, scaleY: height / FILE.height });
  window.hiddenNodes.add(OTHER_NODE);
  window.setText(TEXT, text);
  Object.assign(window.areas.get(TEXT), { size, room: isTranslated() ? width - 14 : Infinity });
}

/** The colour of its word. */
export const colorPlate = (window, text, color) => window.setText(TEXT, text, { color });
