// How pictures in the windows come, go and slide.

/** Steps in which one comes, goes or changes its light (0x359800). */
export const FADE = 5;

export const approach = (from, to, step) => (from < to ? Math.min(to, from + step) : Math.max(to, from - step));

export const within = (value, most) => Math.min(most, Math.max(0, value));
