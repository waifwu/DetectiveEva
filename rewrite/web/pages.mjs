// Long lists, cut into pages.

export function pagesOf(list, size) {
  return Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
}

/** The number of the page `step` pages on, of `count` in all. The first one follows the last one. */
export const goRound = (at, step, count) => (at + step + count) % count;
