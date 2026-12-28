// What EXTRA has to show: which pictures are open, and what they are called in English. The drawn pages and the plain one
// share it.

import { threeDigits } from '../engine/digits.mjs';

const FIRST_FLAG = 19000;

/** A picture is open once the story has shown it. For one with versions the first counts. `seen` null opens all. */
export const isOpen = ({ pictures }, seen) => !seen || seen.has(FIRST_FLAG + pictures[0]);

/** The path of the small picture on the shelf. */
export const thumbnailOf = (entry, seen) => (isOpen(entry, seen) ? `tcg/${threeDigits(entry.thumb)}` : 'nothumb');

const chapterInEnglish = (chapter) => ({ 6: 'last chapter', 7: 'title cards' })[chapter] ?? `chapter ${chapter}`;

/** A picture on the shelf in English. */
export function describe({ number, chapter, pictures }, seen) {
  if (!isOpen({ pictures }, seen)) return `Picture ${number}, not seen in the story yet`;
  const versions = pictures.length > 1 ? `, ${pictures.length} versions` : '';
  return `Picture ${number}, ${chapterInEnglish(chapter)}${versions}`;
}
