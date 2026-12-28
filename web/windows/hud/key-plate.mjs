// A plate with the name of a key, where a window of the fights has the picture of a button. The help window has the same.

import { textWidth } from '../../../engine/letters.mjs';
import { PLATE, shapePlate } from '../plate.mjs';

const RIM = 16; // at both sides of the word, with the slanted ends

/** How wide a plate has to be for its word, and never narrower than it is high. */
const widthOf = ({ text, height, size }) => Math.max(height * 1.15, textWidth(text ?? '', size) + 2 * RIM);

/** By how much it is wider than one with a single letter. */
export const extraWidth = (look) => widthOf(look) - widthOf({ ...look, text: null });

/** Writes on the plate, and makes it as wide as the word needs. `x` and `y` are its middle. */
export function writeKey(plate, look) {
  const { text, x, y, height, size } = look;
  shapePlate(plate, { text, x, y, width: widthOf(look), height, size });
}

/** Opens one for a screen. */
export function openKey(screen, { z, ...look }) {
  const plate = screen.openWindow(PLATE, { z });
  writeKey(plate, look);
  return plate;
}
