// How wide the letters of the game's texts are. Japanese ones stand on a grid: some take half the room of the others.
// In a translation Latin letters are as wide as their font has them, and lines break between words.

import { ADVANCES } from './latin.mjs';
import { isTranslated } from './translation.mjs';

/** The Latin letters are this much bigger than the size of the text says, or they would look small beside the windows. */
export const LATIN_SIZE = 1.06;

/** Letters that take half the width: those with one byte in the original's encoding (0x282980). */
export const isHalfWidth = (char) => /[\u0020-\u007e\uff61-\uff9f]/.test(char);

/** True for the letters that the Latin font draws. */
export const isLatin = (char) => isTranslated() && ADVANCES.has(char);

/** The room that a letter takes. */
export function letterWidth(char, size) {
  if (isLatin(char)) return ADVANCES.get(char) * LATIN_SIZE * size;
  return isHalfWidth(char) ? size / 2 : size;
}

/** How wide a line is. Spaces at its end don't count, as in 0x283710. */
export function textWidth(text, size) {
  let width = 0;
  for (const char of text.trimEnd()) width += letterWidth(char, size);
  return width;
}

/** Where a line may go on below: after a blank, and inside of a word after a dash, dots or a hyphen. Not in Tokyo-3 or W-what. */
const GAPS = /(?<=\s)(?=\S)|(?<=\p{L}\p{P}?—)(?=\p{L})|(?<=\p{L}…)(?=\p{L})|(?<=\p{L}{2}-)(?=\p{L}{2})/u;

/**
 * Breaks a translated text into lines no wider than `room`, and where there is a \n. Blanks stay at the end of their line, so
 * that `join('')` gives the text again.
 */
export function wrap(text, room, size) {
  return text.split('\n').flatMap((paragraph) => {
    const lines = [''];
    for (const piece of paragraph.split(GAPS)) {
      if (lines.at(-1) && textWidth(lines.at(-1) + piece, size) > room) lines.push('');
      lines[lines.length - 1] += piece;
    }
    return lines;
  });
}

/** The same, but with lines about as long as each other, for text that stands in the middle. */
export function wrapEvenly(text, room, size) {
  const lines = wrap(text, room, size);
  if (lines.length < 2) return lines;
  const least = textWidth(text, size) / lines.length;
  for (let narrower = least; narrower < room; narrower += size / 2) {
    const even = wrap(text, narrower, size);
    if (even.length === lines.length) return even;
  }
  return lines;
}
