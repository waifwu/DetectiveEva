// Effects that the program makes by itself: no script names them, so whoever makes them has to ask for their files.

import { EFFECT_SET, filesOf } from '../../figure.mjs';

const EFFECT = 2; // the type

/** The handles of all files that effect `n` needs to play its `clips`. It can be made at once when each is `ready`. */
export function effectFiles(assets, n, clips = [1]) {
  return [
    ...Object.values(filesOf(assets, n, EFFECT_SET, EFFECT)), assets.hits(n),
    ...clips.flatMap((slot) => [assets.clip(n, EFFECT_SET, slot), assets.curves(n, EFFECT_SET, slot)]),
  ].filter((handle) => handle);
}
