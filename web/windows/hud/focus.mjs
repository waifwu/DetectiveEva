// The filter "focus" behind the pause of a fight (0x3472a0): the resting picture goes soft, with all its windows.

import { SOFT } from '../../three/soft.mjs';

/** Steps until it is as strong as it gets, and until it is gone. */
export const FADE = 30;
const MOST = 0.8;

/** How strong it is after some of these steps. All filters start and end gently (0x284fe0). */
export const soften = (steps) => {
  const u = steps / FADE;
  return MOST * u * u * (3 - 2 * u);
};

/** The same for the 3D picture, as `world.focus` has it. */
export const focusOf = (level) => ({ ...SOFT, multiple: 1, add: false, color: [1, 1, 1], alpha: level });
